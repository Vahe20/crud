import type { RequestHandler } from 'express';
import { toApiUser } from '../../db/user-id';
import { clearAuthCookies, setAuthCookies } from '../../utils/auth-cookies';
import { loginSchema, registerSchema } from './auth.schema';
import type { AuthService } from './auth.service';

export function createAuthController(service: AuthService) {
  const register: RequestHandler = async (req, res) => {
    const input = registerSchema.safeParse(req.body);
    if (!input.success) {
      res
        .status(400)
        .json({ message: 'A name, valid email and password of 8+ characters are required' });
      return;
    }

    const { user, accessToken, refreshToken, expiresAt } = await service.register(input.data);
    setAuthCookies(res, accessToken, refreshToken, expiresAt);
    res.status(201).json({ user: toApiUser(user) });
  };

  const login: RequestHandler = async (req, res) => {
    const input = loginSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ message: 'Email and password are required' });
      return;
    }

    const session = await service.login(input.data);
    if (!session) {
      res.status(401).json({ message: 'Invalid email or password' });
      return;
    }

    setAuthCookies(res, session.accessToken, session.refreshToken, session.expiresAt);
    res.json({ user: toApiUser(session.user) });
  };

  const me: RequestHandler = (_req, res) => {
    res.json({ user: toApiUser(res.locals.user) });
  };

  const refresh: RequestHandler = async (req, res) => {
    const token = req.cookies.refreshToken;
    const session = typeof token === 'string' ? await service.refresh(token) : null;

    if (!session) {
      res.status(401).json({ message: 'Unauthorized' });
      return;
    }

    setAuthCookies(res, session.accessToken, session.refreshToken, session.expiresAt);
    res.sendStatus(204);
  };

  const logout: RequestHandler = async (req, res) => {
    await service.logout(req.cookies.refreshToken, req.cookies.accessToken);

    clearAuthCookies(res);
    res.sendStatus(204);
  };

  return { register, login, me, refresh, logout };
}
