import { randomUUID } from 'node:crypto';
import {
  hashTokenId,
  REFRESH_TTL,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../../utils/jwt';
import { hashPassword, verifyPassword } from '../../utils/password';
import type { AuthRepository } from './auth.repository';
import type { LoginDto, RegisterDto } from './auth.schema';

export class AuthService {
  constructor(private readonly auth: AuthRepository) {}

  async register({ name, email, password }: RegisterDto) {
    const passwordHash = await hashPassword(password);
    const { session, tokenId } = this.newSession();
    const user = await this.auth.createAccountWithSession({ name, email, passwordHash }, session);

    return { user, ...this.issueTokens(user.id, session.id, tokenId, session.expiresAt) };
  }

  async login({ email, password }: LoginDto) {
    const account = await this.auth.findAccountByEmail(email);
    if (!account) return null;

    const { passwordHash, ...user } = account;
    if (!passwordHash || !(await verifyPassword(password, passwordHash))) return null;

    const { session, tokenId } = this.newSession();
    if (!(await this.auth.createSession(user.id, passwordHash, session))) return null;

    return { user, ...this.issueTokens(user.id, session.id, tokenId, session.expiresAt) };
  }

  async authenticate(token: string) {
    const claims = this.readToken(token, verifyAccessToken);
    return claims ? this.auth.findSessionUser(claims.sessionId, claims.userId) : null;
  }

  async refresh(token: string) {
    const claims = this.readToken(token, verifyRefreshToken);
    if (!claims) return null;

    const { sessionId, userId, jti } = claims;
    const currentHash = hashTokenId(jti);
    const session = await this.auth.findRefreshSession(sessionId, userId, currentHash);
    if (!session) return null;

    const nextTokenId = randomUUID();
    const rotated = await this.auth.rotateRefreshToken(
      sessionId,
      userId,
      currentHash,
      hashTokenId(nextTokenId),
    );

    return rotated ? this.issueTokens(userId, sessionId, nextTokenId, session.expiresAt) : null;
  }

  async logout(refreshToken: unknown, accessToken: unknown) {
    const session =
      this.readToken(refreshToken, verifyRefreshToken) ??
      this.readToken(accessToken, verifyAccessToken);

    if (session) await this.auth.deleteSession(session.sessionId, session.userId);
  }

  private readToken<Claims>(token: unknown, verify: (token: string) => Claims): Claims | null {
    try {
      return typeof token === 'string' ? verify(token) : null;
    } catch {
      return null;
    }
  }

  private newSession() {
    const tokenId = randomUUID();

    return {
      tokenId,
      session: {
        id: randomUUID(),
        expiresAt: new Date(Date.now() + REFRESH_TTL * 1000),
        tokenHash: hashTokenId(tokenId),
      },
    };
  }

  private issueTokens(userId: string, sessionId: string, tokenId: string, expiresAt: Date) {
    return {
      accessToken: signAccessToken(userId, sessionId),
      refreshToken: signRefreshToken(userId, sessionId, expiresAt, tokenId),
      expiresAt,
    };
  }
}
