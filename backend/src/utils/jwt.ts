import jwt from 'jsonwebtoken';
import { createHash } from 'node:crypto';
import { env } from '../config/env';
import { userIdSchema } from '../db/user-id';

export const ACCESS_TTL = 15 * 60;
export const REFRESH_TTL = 7 * 24 * 60 * 60;

const issuer = 'jwt-auth';
const audience = 'jwt-auth-api';

export function signAccessToken(userId: string, sessionId: string) {
  return jwt.sign({ type: 'access', sid: sessionId }, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    subject: userId,
    issuer,
    audience,
    expiresIn: ACCESS_TTL,
  });
}

export function signRefreshToken(userId: string, sessionId: string, expiresAt: Date, jti: string) {
  return jwt.sign(
    {
      type: 'refresh',
      sid: sessionId,
      exp: Math.floor(expiresAt.getTime() / 1000),
    },
    env.JWT_REFRESH_SECRET,
    {
      algorithm: 'HS256',
      subject: userId,
      jwtid: jti,
      issuer,
      audience,
    },
  );
}

export function hashTokenId(jti: string) {
  return createHash('sha256').update(jti).digest('hex');
}

function verifySessionToken(token: string, type: 'access' | 'refresh', secret: string) {
  const payload = jwt.verify(token, secret, {
    algorithms: ['HS256'],
    issuer,
    audience,
  });

  if (
    typeof payload === 'string' ||
    payload.type !== type ||
    typeof payload.exp !== 'number' ||
    typeof payload.sub !== 'string' ||
    typeof payload.sid !== 'string' ||
    !payload.sid
  ) {
    throw new Error('Invalid session token');
  }

  const userId = userIdSchema.safeParse(payload.sub);
  if (!userId.success) {
    throw new Error('Invalid token subject');
  }

  return { userId: userId.data, sessionId: payload.sid, jti: payload.jti };
}

export function verifyAccessToken(token: string) {
  return verifySessionToken(token, 'access', env.JWT_ACCESS_SECRET);
}

export function verifyRefreshToken(token: string) {
  const payload = verifySessionToken(token, 'refresh', env.JWT_REFRESH_SECRET);

  if (typeof payload.jti !== 'string' || !payload.jti) {
    throw new Error('Invalid refresh token ID');
  }

  return { ...payload, jti: payload.jti };
}
