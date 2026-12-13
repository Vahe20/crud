export type Role = 'ADMIN' | 'USER';

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: Date;
  updatedAt: Date;
};

export type NewUser = { name: string; email: string; passwordHash: string; role?: Role };
export type PasswordUpdate = Partial<NewUser> & { passwordHash: string };
export type SessionData = { id: string; tokenHash: string; expiresAt: Date };

/**
 * User storage. IDs are strings in every implementation: a decimal number in PostgreSQL and
 * a 24-character hex ObjectId in MongoDB. Implementations translate storage errors
 * to domain errors.
 */
export interface UserRepository {
  findAll(): Promise<PublicUser[]>;
  findById(id: string): Promise<PublicUser | null>;
  findCredentials(id: string): Promise<{ passwordHash: string | null } | null>;
  create(data: NewUser): Promise<PublicUser>;
  update(id: string, data: Partial<Pick<NewUser, 'name' | 'email'>>): Promise<PublicUser>;
  /** Updates a member and revokes all sessions atomically when replacing the password. */
  updateMember(id: string, data: Partial<NewUser>): Promise<PublicUser>;
  /** Replaces the password and revokes sessions if the verified hash still matches. */
  updateWithPasswordHash(
    id: string,
    passwordHash: string,
    data: PasswordUpdate,
  ): Promise<PublicUser | null>;
  deleteWithPasswordHash(id: string, passwordHash: string): Promise<boolean>;
  deleteMember(id: string): Promise<void>;
  /** Creates the administrator, or resets the name and password of an existing one. */
  ensureDefaultAdmin(account: Pick<NewUser, 'name' | 'email' | 'passwordHash'>): Promise<void>;
}

export interface AuthRepository {
  createAccountWithSession(
    account: Pick<NewUser, 'name' | 'email' | 'passwordHash'>,
    session: SessionData,
  ): Promise<PublicUser>;
  findAccountByEmail(email: string): Promise<(PublicUser & { passwordHash: string | null }) | null>;
  /** Adds a session only if the password hash has not changed since it was verified. */
  createSession(
    userId: string,
    verifiedPasswordHash: string,
    session: SessionData,
  ): Promise<boolean>;
  findSessionUser(id: string, userId: string): Promise<PublicUser | null>;
  findRefreshSession(
    id: string,
    userId: string,
    tokenHash: string,
  ): Promise<{ expiresAt: Date } | null>;
  rotateRefreshToken(
    id: string,
    userId: string,
    currentHash: string,
    nextHash: string,
  ): Promise<boolean>;
  deleteSession(id: string, userId: string): Promise<void>;
  deleteExpiredSessions(cutoff: Date, limit: number): Promise<number>;
}

export interface Database {
  readonly provider: 'postgres' | 'mongo';
  readonly users: UserRepository;
  readonly auth: AuthRepository;
  checkReadiness(): Promise<boolean>;
  close(): Promise<void>;
}
