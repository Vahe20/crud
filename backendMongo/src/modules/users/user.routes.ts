import { Router, type RequestHandler } from 'express';
import { requireAdmin } from '../../middlewares/auth';
import { createUserController } from './user.controller';
import type { UserService } from './user.service';

export function createUserRouter(service: UserService, requireAuth: RequestHandler) {
  const controller = createUserController(service);
  const router = Router();

  router.use(requireAuth);
  router.get('/me', controller.me);
  router.patch('/me', controller.updateMe);
  router.delete('/me', controller.deleteMe);
  router.use(requireAdmin);
  router.get('/', controller.list);
  router.get('/:id', controller.get);
  router.post('/', controller.create);
  router.patch('/:id', controller.update);
  router.delete('/:id', controller.deleteUser);

  return router;
}
