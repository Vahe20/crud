import type { ErrorRequestHandler } from 'express';
import { Prisma } from '../generated/prisma/client';

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof SyntaxError && 'type' in error && error.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'Invalid JSON body' });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      res.status(409).json({ message: 'A user with this email already exists' });
      return;
    }

    if (error.code === 'P2025') {
      res.status(404).json({ message: 'User not found' });
      return;
    }
  }

  console.error(error);
  res.status(500).json({ message: 'Internal server error' });
};
