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

## Vite template notes

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is enabled on this template. See [this documentation](https://react.dev/learn/react-compiler) for more information.

Note: This will impact Vite dev & build performances.
You can also try [the experimental native React Compiler support in plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react/README.md#rust-react-compiler) by using `compiler: true` in the plugin options instead of using the Babel plugin.

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
]);
```

You can also install [eslint-plugin-react-x](https://npmx.dev/package/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://npmx.dev/package/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x';
import reactDom from 'eslint-plugin-react-dom';

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
]);
```
