import { Schema, type Connection, type Types } from 'mongoose';
import { sessionSchema, type Session } from './session.model';

export const userRoles = ['ADMIN', 'USER'] as const;

export type User = {
  _id: Types.ObjectId;
  name: string;
  email: string;
  role: (typeof userRoles)[number];
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
  sessions: Session[];
};

const userSchema = new Schema<User>(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    role: { type: String, enum: userRoles, default: 'USER', required: true },
    passwordHash: { type: String, required: true, select: false },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
    sessions: { type: [sessionSchema], default: [], select: false },
  },
  { versionKey: false },
);

userSchema.index({ createdAt: -1, _id: -1 });
userSchema.index({ 'sessions.expiresAt': 1 });

export function createUserModel(connection: Connection) {
  return connection.model<User>('User', userSchema, 'users_objectid');
}

export type UserModel = ReturnType<typeof createUserModel>;
