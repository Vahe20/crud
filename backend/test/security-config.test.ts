import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { test } from 'node:test';
import type { Request, Response } from 'express';
import { createSecurityHeaders } from '../src/middlewares/security-headers';

test('production keeps secure cookies and HSTS with an HTTP frontend origin', async () => {
  process.env.DOTENV_CONFIG_PATH = resolve(__dirname, '../.env.example');
  process.env.NODE_ENV = 'production';
  process.env.CLIENT_URL = 'http://frontend.example.test';
  process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
  process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);
  delete process.env.COOKIE_SECURE;

  const { cookieSecure } = await import('../src/config/env');
  assert.equal(cookieSecure, true);

  const headers = new Map<string, string>();
  const res = {
    set(field: string | Record<string, string>, value?: string) {
      if (typeof field === 'string' && value !== undefined) headers.set(field, value);
      if (typeof field !== 'string') {
        for (const [name, value] of Object.entries(field)) headers.set(name, value);
      }
    },
  };
  createSecurityHeaders({ hsts: cookieSecure })(
    {} as Request,
    res as unknown as Response,
    () => {},
  );

  assert.equal(headers.get('Strict-Transport-Security'), 'max-age=15552000');
  const csp = headers.get('Content-Security-Policy');
  assert.ok(csp);
  assert.match(csp, /style-src [^;]* https:\/\/fonts\.googleapis\.com;/);
  assert.match(csp, /font-src 'self' https:\/\/fonts\.gstatic\.com;/);
});
