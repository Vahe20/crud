import type { Response, CookieOptions } from 'express';
import { env } from '../config/env';
import { ACCESS_TTL } from './jwt';

const baseOptions: CookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax',
};

const accessOptions: CookieOptions = {
  ...baseOptions,
  path: '/',
};

const refreshOptions: CookieOptions = {
  ...baseOptions,
  path: '/api/auth',
};

export function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string,
  expiresAt: Date,
) {
  res.cookie('accessToken', accessToken, {
    ...accessOptions,
    maxAge: ACCESS_TTL * 1000,
  });

  res.cookie('refreshToken', refreshToken, {
    ...refreshOptions,
    expires: expiresAt,
  });
}

export function clearAuthCookies(res: Response) {
  res.clearCookie('accessToken', accessOptions);
  res.clearCookie('refreshToken', refreshOptions);
}
