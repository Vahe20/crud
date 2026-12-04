import type { RequestHandler } from 'express';
import type { AuthService } from '../modules/auth/auth.service';

export function createRequireAuth(service: AuthService): RequestHandler {
  return async (req, res, next) => {
    const token = req.cookies.accessToken;
    const user = typeof token === 'string' ? await service.authenticate(token) : null;

    if (!user) {
      res.status(401).json({ message: 'Unauthorized' });
      return;
    }

    res.locals.user = user;
    next();
  };
}

export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.user?.role !== 'ADMIN') {
    res.status(403).json({ message: 'Admin access required' });
    return;
  }
  next();
};
