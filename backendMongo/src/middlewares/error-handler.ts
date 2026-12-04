import type { ErrorRequestHandler } from 'express';
import { DuplicateEmailError, UserNotFoundError } from '../modules/users/user.repository';

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof SyntaxError && 'type' in error && error.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'Invalid JSON body' });
    return;
  }

  if (error instanceof DuplicateEmailError) {
    res.status(409).json({ message: 'A user with this email already exists' });
    return;
  }

  if (error instanceof UserNotFoundError) {
    res.status(404).json({ message: 'User not found' });
    return;
  }

  console.error(error);
  res.status(500).json({ message: 'Internal server error' });
};
