import express, { type RequestHandler } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { createDatabaseReadinessCheck } from './config/database-readiness';
import { env } from './config/env';
import { databaseSchema, prisma } from './config/prisma';
import { createRequireAuth } from './middlewares/auth';
import { errorHandler } from './middlewares/error-handler';
import { notFound } from './middlewares/not-found';
import path from 'node:path';
import { AuthRepository } from './modules/auth/auth.repository';
import { createAuthRouter } from './modules/auth/auth.routes';
import { AuthService } from './modules/auth/auth.service';
import { UserRepository } from './modules/users/user.repository';
import { createUserRouter } from './modules/users/user.routes';
import { UserService } from './modules/users/user.service';

const clientOrigin = env.CLIENT_URL ? new URL(env.CLIENT_URL).origin : undefined;
const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

const frontendDist = path.resolve(__dirname, '../../frontend/dist');

const serveFrontend: RequestHandler = (_req, res, next) => {
  res.sendFile('index.html', { root: frontendDist }, (error) => {
    if (error && 'code' in error && error.code === 'ENOENT') next();
    else if (error) next(error);
  });
};

export function createApp() {
  const app = express();
  const checkDatabaseReadiness = createDatabaseReadinessCheck(env.DATABASE_URL);

  app.disable('x-powered-by');
  if (env.TRUSTED_PROXY_IPS.length > 0) app.set('trust proxy', env.TRUSTED_PROXY_IPS);
  if (clientOrigin) {
    app.use(
      cors({
        origin: clientOrigin,
        credentials: true,
        allowedHeaders: ['Content-Type'],
      }),
    );
  }

  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');

    const origin = req.get('Origin');
    if (
      !safeMethods.has(req.method) &&
      origin !== undefined &&
      origin !== clientOrigin &&
      origin !== `${req.protocol}://${req.get('Host')}`
    ) {
      res.status(403).json({ message: 'Origin is not allowed' });
      return;
    }

    next();
  });
  app.use(express.json());
  app.use(cookieParser());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/ready', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (await checkDatabaseReadiness()) {
      res.json({ status: 'ready' });
      return;
    }
    res.status(503).json({ status: 'unavailable' });
  });

  const auth = new AuthService(new AuthRepository(prisma, databaseSchema));
  const users = new UserService(new UserRepository(prisma));
  const requireAuth = createRequireAuth(auth);

  app.use('/api/auth', createAuthRouter(auth, requireAuth));
  app.use('/api/users', createUserRouter(users, requireAuth));

  app.use(express.static(frontendDist));
  app.get(['/profile', '/users', '/admin', '/profile.html', '/admin.html'], serveFrontend);
  app.get('/{*page}', (req, res, next) => {
    if (/^\/api(?:\/|$)/i.test(req.path)) return next();

    res.vary('Accept');
    if (req.accepts(['json', 'html']) !== 'html') return next();

    res.status(404);
    return serveFrontend(req, res, next);
  });

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
