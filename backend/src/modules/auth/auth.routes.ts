import { createHash } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createAuthController } from './auth.controller';
import { loginSchema } from './auth.schema';
import type { AuthService } from './auth.service';

const minute = 60_000;
const limitResponse = {
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts. Please try again later.' },
} as const;

export function createAuthRouter(
  service: AuthService,
  requireAuth: RequestHandler,
  { client = 20, total = 60, account = 8 } = {},
) {
  const controller = createAuthController(service);
  const router = Router();

  // Login and registration share the per-client and process-wide counters.
  const byClient = rateLimit({
    ...limitResponse,
    identifier: 'auth-client',
    windowMs: 15 * minute,
    limit: client,
  });
  const byProcess = rateLimit({
    ...limitResponse,
    identifier: 'auth-process',
    windowMs: minute,
    limit: total,
    keyGenerator: () => 'auth',
  });
  const byAccount = rateLimit({
    ...limitResponse,
    identifier: 'auth-account',
    windowMs: 15 * minute,
    limit: account,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode !== 401,
    skip: (req) => !loginSchema.safeParse(req.body).success,
    keyGenerator: (req) => {
      const email = loginSchema.shape.email.parse(req.body?.email);
      return createHash('sha256').update(email).digest('hex');
    },
  });

  router.post('/register', byClient, byProcess, controller.register);
  router.post('/login', byClient, byProcess, byAccount, controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', requireAuth, controller.me);

  return router;
}
