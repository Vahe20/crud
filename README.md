# CRUD Admin Panel

A user management panel with registration, sign-in, profile editing, and administrator tools. The frontend uses React, TypeScript, and Vite. The Express API uses Prisma and PostgreSQL.

## Local setup

Install Node.js 24 or later and PostgreSQL. Create a database and a role with permission to apply migrations. Run the following commands from the project root.

```sh
npm --prefix backend ci
npm --prefix frontend ci
cp backend/.env.example backend/.env
```

In `backend/.env`, set the `DATABASE_URL` connection string and two distinct secrets, `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`. Run `openssl rand -hex 32` separately for each secret.

```sh
npm --prefix backend run prisma:generate
npm --prefix backend run prisma:deploy
```

To create an administrator, set `DEFAULT_ADMIN_EMAIL`, `DEFAULT_ADMIN_NAME`, and `DEFAULT_ADMIN_PASSWORD` in `backend/.env`, then run `npm --prefix backend run prisma:seed`.

Start the API and frontend in separate terminals.

```sh
npm --prefix backend run dev
npm --prefix frontend run dev
```

Open the URL printed by Vite. Vite forwards `/api` requests to `http://127.0.0.1:3000`. If the API listens at a different address, set `CRUD_API_TARGET` when starting Vite.

See the [frontend guide](frontend/README.md) for Docker Compose setup and instructions for serving the production frontend build.

## Checks

```sh
npm --prefix frontend run check
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix backend run check
npm --prefix backend test
```
