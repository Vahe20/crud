import type { RequestHandler } from 'express';
import type { ZodError } from 'zod';
import { clearAuthCookies } from '../../utils/auth-cookies';
import { userIdSchema } from '../../utils/user-id';
import {
  createUserSchema,
  deleteProfileSchema,
  updateProfileSchema,
  updateUserSchema,
} from './user.schema';
import type { UserService } from './user.service';

function validationMessage(error: ZodError, fallback: string) {
  return error.issues.some((issue) => issue.path[0] === 'email')
    ? 'Enter a valid email address of up to 254 characters.'
    : fallback;
}

export function createUserController(service: UserService) {
  const list: RequestHandler = async (_req, res) => {
    res.json(await service.list());
  };

  const get: RequestHandler = async (req, res) => {
    const id = userIdSchema.safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({ message: 'Invalid user ID' });
      return;
    }

    const user = await service.get(id.data);
    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    res.json(user);
  };

  const me: RequestHandler = (_req, res) => {
    res.json({ user: res.locals.user });
  };

  const create: RequestHandler = async (req, res) => {
    const input = createUserSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({
        message: validationMessage(
          input.error,
          'name and a password of 8+ characters are required',
        ),
      });
      return;
    }

    res.status(201).json(await service.create(input.data));
  };

  const update: RequestHandler = async (req, res) => {
    const id = userIdSchema.safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({ message: 'Invalid user ID' });
      return;
    }

    const input = updateUserSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ message: validationMessage(input.error, 'Invalid user data') });
      return;
    }

    if (id.data === res.locals.user.id && input.data.password !== undefined) {
      res.status(400).json({ message: 'Change your own password in your profile' });
      return;
    }

    res.json(await service.update(id.data, input.data));
  };

  const updateMe: RequestHandler = async (req, res) => {
    const input = updateProfileSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ message: validationMessage(input.error, 'Invalid profile data') });
      return;
    }

    const { accountId, password, currentPassword, ...profile } = input.data;
    const userId = res.locals.user.id;
    if (accountId !== userId) {
      res.status(409).json({
        code: 'ACCOUNT_CHANGED',
        message: 'Account changed. Review your profile before saving it.',
      });
      return;
    }

    if (password === undefined) {
      res.json(await service.update(userId, profile));
      return;
    }

    if (!currentPassword) {
      res.status(400).json({ message: 'Current password is required to set a new password' });
      return;
    }

    const updated = await service.updateOwnPassword(userId, currentPassword, {
      ...profile,
      password,
    });
    if (!updated) {
      res.status(403).json({ message: 'Incorrect current password' });
      return;
    }

    res.json(updated);
  };

  const deleteMe: RequestHandler = async (req, res) => {
    const input = deleteProfileSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ message: 'A valid account ID and current password are required' });
      return;
    }

    const userId = res.locals.user.id;
    if (input.data.accountId !== userId) {
      res.status(409).json({ message: 'Account changed. Review your profile before deleting it.' });
      return;
    }

    if (!(await service.deleteOwnAccount(userId, input.data.currentPassword))) {
      res.status(403).json({ message: 'Incorrect current password' });
      return;
    }

    clearAuthCookies(res);
    res.sendStatus(204);
  };

  const deleteUser: RequestHandler = async (req, res) => {
    const id = userIdSchema.safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({ message: 'Invalid user ID' });
      return;
    }
    if (id.data === res.locals.user.id) {
      res.status(400).json({ message: 'You cannot delete your own admin account' });
      return;
    }

    await service.delete(id.data);
    res.sendStatus(204);
  };

  return { list, get, me, create, update, updateMe, deleteMe, deleteUser };
}
