# syntax=docker/dockerfile:1
# Imagem única da API (serviço `api` e task `migrate`). Plataforma: linux/amd64.
# Node 22: a versão que o projeto já usa (@types/node ^22), glibc + OpenSSL 3.

ARG NODE_IMAGE=node:22-bookworm-slim

# ---- base: OpenSSL para o engine do Prisma -------------------------------
FROM ${NODE_IMAGE} AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ---- build: dependências completas, client do Prisma e build do Nest -----
FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

# ---- prod-deps: só dependências de produção + client gerado --------------
FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY prisma ./prisma
RUN npx prisma generate

# ---- final ---------------------------------------------------------------
FROM base AS final
ENV NODE_ENV=production \
    PRISMA_HIDE_UPDATE_MESSAGE=1 \
    CHECKPOINT_DISABLE=1
COPY --chown=node:node package.json ./
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node prisma ./prisma
USER node
EXPOSE 3333
# `node` direto (sem npm): o SIGTERM chega ao processo e a drenagem funciona.
CMD ["node", "dist/main"]
