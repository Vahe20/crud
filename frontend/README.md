# CRUD frontend

## First-time setup

Use Node.js 24 or later and a running PostgreSQL server. Create a database and a role with permission to apply the migrations. Run these commands from the project root.

```sh
npm --prefix backend ci
npm --prefix frontend ci
cp backend/.env.example backend/.env
```

Set `DATABASE_URL` in `backend/.env` to the PostgreSQL connection URL. If the password contains URL-reserved characters, percent-encode them in the URL. Set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` to two distinct secrets of at least 64 characters. Run `openssl rand -hex 32` separately for each secret.

Generate the Prisma client and apply the checked-in migrations before starting the backend.

```sh
npm --prefix backend run prisma:generate
npm --prefix backend run prisma:deploy
```

For a new database, set `DEFAULT_ADMIN_EMAIL`, `DEFAULT_ADMIN_NAME`, and a strong `DEFAULT_ADMIN_PASSWORD` in `backend/.env`, then run `npm --prefix backend run prisma:seed` if you need an administrator.

## Development

From the project root, run these commands in separate terminals.

```sh
npm --prefix backend run dev
npm --prefix frontend run dev
```

Open the URL printed by Vite. Vite forwards `/api` to `http://127.0.0.1:3000`. Set `CRUD_API_TARGET` in the Vite process environment if the backend listens at a different address.

## Serve the production frontend build

Complete the first-time setup above and apply `npm --prefix backend run prisma:deploy` after pulling any new migrations. Then run these commands from the project root and open the backend URL.

```sh
npm --prefix frontend run build
npm --prefix backend start
```

## Run with Docker Compose

Copy `docker/.env.example` to `docker/.env` on first setup and set `CRUD_DB_PASSWORD`. Configure the JWT secrets in `backend/.env`. Then run these commands from the project root.

```sh
cd docker
docker compose up --build
```

Compose creates the `crud` database on the `crud_postgres-data` volume on first start and applies the migrations before starting the backend.
