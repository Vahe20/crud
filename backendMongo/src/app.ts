import express, { type RequestHandler } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { cookieSecure, env } from './config/env';
import type { Database } from './config/database';
import { createRequireAuth } from './middlewares/auth';
import { errorHandler } from './middlewares/error-handler';
import { notFound } from './middlewares/not-found';
import { createSecurityHeaders } from './middlewares/security-headers';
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

export function createApp(database: Database) {
  const app = express();

  app.disable('x-powered-by');
  app.use(createSecurityHeaders({ hsts: cookieSecure }));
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
    try {
      if (database.connection.readyState === 1 && database.connection.db) {
        await database.connection.db.command({ ping: 1 }, { timeoutMS: 1000 });
        res.json({ status: 'ready' });
        return;
      }
    } catch {
      // An unavailable database only affects readiness.
    }
    res.status(503).json({ status: 'unavailable' });
  });

  const userRepository = new UserRepository(database.users);
  const auth = new AuthService(new AuthRepository(database.users, userRepository));
  const users = new UserService(userRepository);
  const requireAuth = createRequireAuth(auth);

  app.use('/api/auth', createAuthRouter(auth, requireAuth));
  app.use('/api/users', createUserRouter(users, requireAuth));

  app.use(
    '/assets',
    express.static(path.join(frontendDist, 'assets'), { immutable: true, maxAge: '1y' }),
  );
  app.use(express.static(frontendDist));
  app.get(['/profile', '/users'], serveFrontend);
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
