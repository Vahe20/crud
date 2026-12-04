FROM node:24-bookworm-slim AS frontend-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:24-bookworm-slim AS backend-base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend

FROM backend-base AS backend-build
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
RUN DATABASE_URL=postgresql://crud@localhost:5432/crud npm run prisma:generate \
  && npm run build

FROM node:24-bookworm-slim AS mongo-runtime
WORKDIR /app/backendMongo
COPY backendMongo/package.json backendMongo/package-lock.json ./
RUN npm ci
COPY backendMongo/tsconfig.json ./
COPY backendMongo/src/ ./src/
RUN npm run build
COPY --from=frontend-build /app/frontend/dist/ /app/frontend/dist/
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "--import", "tsx", "src/index.ts"]

FROM backend-base AS runtime
COPY --from=backend-build --chown=node:node /app/backend/ ./
COPY --from=frontend-build --chown=node:node /app/frontend/dist/ /app/frontend/dist/
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "--import", "tsx", "src/index.ts"]
