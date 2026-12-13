import { hashPassword, verifyPassword } from '../../utils/password';
import type { UserRepository } from './user.repository';
import type { CreateUserDto, UpdateUserDto } from './user.schema';

export class UserService {
  constructor(private readonly users: UserRepository) {}

  list() {
    return this.users.findAll();
  }

  get(id: string) {
    return this.users.findById(id);
  }

  async create({ password, ...user }: CreateUserDto) {
    return this.users.create({ ...user, passwordHash: await hashPassword(password) });
  }

  async update(id: string, { password, ...user }: UpdateUserDto) {
    const passwordHash = password === undefined ? undefined : await hashPassword(password);
    return this.users.updateMember(id, { ...user, passwordHash });
  }

  updateOwnProfile(id: string, profile: Pick<UpdateUserDto, 'name' | 'email'>) {
    return this.users.update(id, profile);
  }

  async updateOwnPassword(
    id: string,
    currentPassword: string,
    { password, ...profile }: Omit<UpdateUserDto, 'role'> & { password: string },
  ) {
    const currentHash = await this.verifyCurrentPassword(id, currentPassword);
    if (!currentHash) return null;

    const passwordHash = await hashPassword(password);
    return this.users.updateWithPasswordHash(id, currentHash, { ...profile, passwordHash });
  }

  async deleteOwnAccount(id: string, currentPassword: string) {
    const currentHash = await this.verifyCurrentPassword(id, currentPassword);
    return currentHash ? this.users.deleteWithPasswordHash(id, currentHash) : false;
  }

  delete(id: string) {
    return this.users.deleteMember(id);
  }

  private async verifyCurrentPassword(id: string, currentPassword: string) {
    const credentials = await this.users.findCredentials(id);
    const passwordHash = credentials?.passwordHash;
    return passwordHash && (await verifyPassword(currentPassword, passwordHash))
      ? passwordHash
      : null;
  }
}
