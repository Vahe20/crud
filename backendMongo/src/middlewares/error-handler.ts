import type { ErrorRequestHandler } from 'express';
import {
  DuplicateEmailError,
  ProtectedAdministratorError,
  UserNotFoundError,
} from '../modules/users/user.repository';

function clientErrorStatus(error: unknown) {
  if (typeof error !== 'object' || error === null || !('status' in error)) return undefined;
  const { status } = error;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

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

  if (error instanceof ProtectedAdministratorError) {
    res.status(403).json({ message: error.message });
    return;
  }

  const status = clientErrorStatus(error);
  if (status) {
    res.status(status).json({
      message: status === 413 ? 'Request body is too large' : 'Invalid request',
    });
    return;
  }

  console.error(error);
  res.status(500).json({ message: 'Internal server error' });
};
