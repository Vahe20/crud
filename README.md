# CRUD Admin Panel

A user management panel with registration, sign-in, profile editing, and administrator tools. The frontend uses React, TypeScript, and Vite. The Express API is available in PostgreSQL (Prisma) and MongoDB (Mongoose) versions.

## Local setup with PostgreSQL

Install Node.js 24 or later and PostgreSQL. Create a database and a role with permission to apply migrations. Run the following commands from the project root.

```sh
npm --prefix backend ci
npm --prefix frontend ci
cp backend/.env.example backend/.env
```

In `backend/.env`, set the `DATABASE_URL` connection string and two distinct secrets, `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`. Percent-encode any URL-reserved characters in the database password. Run `openssl rand -hex 32` separately for each secret.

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

### Serve the production frontend locally

After completing the local setup, apply any new migrations and run the following commands. Open the backend URL to use the built frontend.

```sh
npm --prefix backend run prisma:deploy
npm --prefix frontend run build
npm --prefix backend start
```

## Docker Compose

Install Docker with the Compose plugin. Run these commands from the project root. On first setup, copy the example environment files.

```sh
cp docker/.env.example docker/.env
cp backend/.env.example backend/.env
cp backendMongo/.env.example backendMongo/.env
```

Set `CRUD_DB_PASSWORD` and `CRUD_MONGO_PASSWORD` in `docker/.env`. Generate each password separately with `openssl rand -hex 24`. In both backend environment files, set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`. Generate a separate value for each secret with `openssl rand -hex 32`. Compose supplies the database connection settings to each backend.

### Build both stacks

```sh
docker compose --env-file docker/.env -f docker/compose.yaml build &&
docker compose --env-file docker/.env -f docker/compose.mongo.yaml build
```

### Build and start both stacks

```sh
docker compose --env-file docker/.env -f docker/compose.yaml up --build --wait &&
docker compose --env-file docker/.env -f docker/compose.mongo.yaml up --build --wait
```

The PostgreSQL stack applies Prisma migrations before starting its API. Both stacks serve the built frontend and store data in separate Docker volumes.

| Stack      | Default URL             |
| ---------- | ----------------------- |
| PostgreSQL | <http://127.0.0.1:3000> |
| MongoDB    | <http://localhost:3001> |

Use the two hostnames shown above when signing into both stacks in the same browser. This keeps their session cookies separate.

## Checks

```sh
npm --prefix frontend run check
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix backend run check
npm --prefix backend test
```
