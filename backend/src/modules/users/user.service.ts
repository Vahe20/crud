import { hashPassword, verifyPassword } from '../../utils/password';
import type { UserRepository } from './user.repository';
import type { CreateUserDto, UpdateUserDto } from './user.schema';

export class UserService {
  constructor(private readonly users: UserRepository) {}

  list() {
    return this.users.findAll();
  }

  get(id: number) {
    return this.users.findById(id);
  }

  async create({ password, ...user }: CreateUserDto) {
    return this.users.create({ ...user, passwordHash: await hashPassword(password) });
  }

  async update(id: number, { password, ...user }: UpdateUserDto) {
    if (password === undefined) return this.users.update(id, user);

    const passwordHash = await hashPassword(password);
    return this.users.replacePassword({ id }, { ...user, passwordHash });
  }

  async updateOwnPassword(
    id: number,
    currentPassword: string,
    { password, ...profile }: Omit<UpdateUserDto, 'role'> & { password: string },
  ) {
    const currentHash = await this.verifyCurrentPassword(id, currentPassword);
    if (!currentHash) return null;

    const passwordHash = await hashPassword(password);
    return this.users.updateWithPasswordHash(id, currentHash, { ...profile, passwordHash });
  }

  async deleteOwnAccount(id: number, currentPassword: string) {
    const currentHash = await this.verifyCurrentPassword(id, currentPassword);
    return currentHash ? this.users.deleteWithPasswordHash(id, currentHash) : false;
  }

  delete(id: number) {
    return this.users.delete(id);
  }

  private async verifyCurrentPassword(id: number, currentPassword: string) {
    const credentials = await this.users.findCredentials(id);
    const passwordHash = credentials?.passwordHash;
    return passwordHash && (await verifyPassword(currentPassword, passwordHash))
      ? passwordHash
      : null;
  }
}
