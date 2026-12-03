import 'dotenv/config';
import { prisma } from '../src/config/prisma';
import { seedDefaultAdmin } from './seed-admin';

const adminEmail = process.env.DEFAULT_ADMIN_EMAIL?.trim().toLowerCase();
const adminPassword = process.env.DEFAULT_ADMIN_PASSWORD;
const adminName = process.env.DEFAULT_ADMIN_NAME?.trim() || 'Admin User';

if (!adminEmail || !adminPassword) {
  throw new Error('DEFAULT_ADMIN_EMAIL and DEFAULT_ADMIN_PASSWORD must be defined');
}

if (adminPassword.length < 8) {
  throw new Error('DEFAULT_ADMIN_PASSWORD must contain at least 8 characters');
}

const requiredAdminEmail = adminEmail;
const requiredAdminPassword = adminPassword;

async function main() {
  const admin = await seedDefaultAdmin(prisma, {
    email: requiredAdminEmail,
    name: adminName,
    password: requiredAdminPassword,
  });

  console.log(`Default admin is ready: ${admin.email} (${admin.role})`);
}

main()
  .catch((error) => {
    console.error('Failed to seed default admin', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
