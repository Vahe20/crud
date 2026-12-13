import { Schema } from 'mongoose';

export type Session = {
  id: string;
  tokenHash: string;
  expiresAt: Date;
};

export const sessionSchema = new Schema<Session>(
  {
    id: { type: String, required: true },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { _id: false, id: false },
);
