# syntax=docker/dockerfile:1
# Imagem do web (Next.js standalone). Plataforma: linux/amd64.
# O contexto de build é a RAIZ do monorepo (o codegen lê o schema da API):
#   docker build --platform linux/amd64 -f accessflow-web/Dockerfile -t accessflow-web:<sha> .
# Nenhuma configuração entra na imagem: as variáveis (APP_URL, API_INTERNAL_URL,
# COGNITO_*, SESSION_SECRET) são lidas em runtime, no servidor.

ARG NODE_IMAGE=node:22-bookworm-slim

# ---- deps: dependências completas (o build precisa das de dev) -----------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app/accessflow-web
COPY accessflow-web/package.json accessflow-web/package-lock.json ./
RUN npm ci

# ---- build: codegen + next build -----------------------------------------
FROM deps AS build
ENV NEXT_TELEMETRY_DISABLED=1
# O codegen espera o schema em ../accessflow-api/src/graphql/schema.gql.
COPY accessflow-api/src/graphql/schema.gql /app/accessflow-api/src/graphql/schema.gql
COPY accessflow-web ./
# `npm run build` roda o codegen (prebuild) e depois o next build.
RUN npm run build

# ---- final: só o standalone, os estáticos e o public ---------------------
FROM ${NODE_IMAGE} AS final
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/accessflow-web/.next/standalone ./
COPY --from=build --chown=node:node /app/accessflow-web/.next/static ./.next/static
COPY --from=build --chown=node:node /app/accessflow-web/public ./public
USER node
EXPOSE 3000
# `node` direto (sem npm): o SIGTERM do ECS chega ao processo.
CMD ["node", "server.js"]
