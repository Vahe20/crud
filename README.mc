# CRUD Admin Panel

Панель управления пользователями с регистрацией, входом, редактированием профиля и административными операциями. Фронтенд использует React, TypeScript и Vite. API работает на Express с Prisma и PostgreSQL.

## Локальный запуск

Понадобятся Node.js 24 или новее и PostgreSQL. Создайте базу данных и роль с правом применять миграции. Выполняйте команды из корня проекта.

```sh
npm --prefix backend ci
npm --prefix frontend ci
cp backend/.env.example backend/.env
```

В `backend/.env` укажите строку подключения `DATABASE_URL` и два разных секрета `JWT_ACCESS_SECRET` и `JWT_REFRESH_SECRET`. Для каждого секрета отдельно выполните `openssl rand -hex 32`.

```sh
npm --prefix backend run prisma:generate
npm --prefix backend run prisma:deploy
```

Если нужен администратор, заполните `DEFAULT_ADMIN_EMAIL`, `DEFAULT_ADMIN_NAME` и `DEFAULT_ADMIN_PASSWORD` в `backend/.env`, затем выполните `npm --prefix backend run prisma:seed`.

Запустите API и фронтенд в отдельных терминалах.

```sh
npm --prefix backend run dev
npm --prefix frontend run dev
```

Откройте адрес, который выведет Vite. Запросы к `/api` направляются на `http://127.0.0.1:3000`. Если API слушает другой адрес, задайте `CRUD_API_TARGET` при запуске Vite.

Инструкции по запуску через Docker Compose и обслуживанию собранного фронтенда находятся в [руководстве по запуску](frontend/README.md).

## Проверки

```sh
npm --prefix frontend run check
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix backend run check
npm --prefix backend test
```
