# accessflow-web

Front-end do AccessFlow (Next.js 16, App Router, React 19, Tailwind 4, shadcn/ui sobre Base UI). Em produção roda no
ECS Fargate atrás de CloudFront e ALB. O `AGENTS.md` avisa que este Next tem mudanças em relação ao que você conhece:
leia o guia certo em `node_modules/next/dist/docs/` antes de mexer em algo do framework.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento (roda o codegen antes) |
| `npm run lint` | ESLint, incluindo a fronteira entre módulos |
| `npm run typecheck` | `tsc --noEmit` (roda o codegen antes) |
| `npm test` | Vitest (`npm run test:watch` para acompanhar) |
| `npm run build` | `next build` standalone (roda o codegen antes) |
| `npm run codegen` | Gera os tipos GraphQL em `src/infra/graphql/generated/` (ignorada pelo git) |

O codegen lê o schema em `../accessflow-api/src/graphql/schema.gql`. A imagem Docker é construída a partir da **raiz do
monorepo**: `docker build --platform linux/amd64 -f accessflow-web/Dockerfile .`. O `.dockerignore` fica na raiz.

## Arquitetura

```
src/
  app/            rotas finas: só montam uma página de presentation/ (e os route handlers de app/api/)
  presentation/   layouts, páginas, providers, dev toolbar
  modules/<m>/    components, containers, hooks, schemas, fixtures (e graphql/ e services/ onde há API real)
  shared/         components (ui = shadcn), hooks, lib. Genérico: não importa de modules/
  infra/          config, http (client GraphQL), graphql (codegen), mocks
```

Módulos: `access-control`, `audit`, `auth`, `identity`, `integrations`, `invitations`, `members`, `organizations`.

**Fronteira entre módulos** (`import/no-restricted-paths` em `eslint.config.mjs`): de fora de um módulo, só se importa
de `containers/` e `schemas/`. Não há barrel `index.ts`. `shared/` não importa de `modules/`. O lint resolve pelo caminho
real, então vale também para imports relativos. Os tipos vêm de schemas zod em `schemas/`.

## Regras

- **Sem `NEXT_PUBLIC_*`.** A mesma imagem serve qualquer ambiente, então toda configuração é lida em runtime, no servidor.
- **A configuração só no servidor:** `infra/config/server.ts` (`getServerEnv()`), com `import "server-only"`. A validação
  (zod) acontece na primeira leitura, nunca no `next build`. Não importe esse módulo de client component.
- **O navegador nunca fala com a API.** O client GraphQL (`infra/http/graphql/api.ts`) chama `/api/graphql`, o proxy do
  BFF, que repassa para `API_INTERNAL_URL`. Não use axios nem `fetch` direto para a API.
- **Tokens só no cookie httpOnly do BFF** (criptografado com `SESSION_SECRET`). Nunca em `localStorage`, estado de React
  ou variável acessível ao JavaScript do navegador.
- **Nada de segredos no código** nem em log. Erros de configuração listam só os nomes das variáveis.
- `GET /api/health` é o liveness do ALB: não pode depender da API nem da sessão.
- O `next.config.ts` define a CSP de base (com `'unsafe-inline'`, porque nonce é incompatível com `cacheComponents` e PPR)
  e os headers de segurança. Mudar a CSP é decisão de segurança: não afrouxe sem pedir.
- Mensagens de erro de domínio vêm de `shared/lib/api-errors.ts` (`apiErrorMessage(code)`).

## Variáveis de ambiente (servidor)

`NODE_ENV`, `PORT`, `HOSTNAME`, `APP_URL`, `API_INTERNAL_URL`, `COGNITO_DOMAIN`, `COGNITO_ISSUER`, `COGNITO_CLIENT_ID`,
`SESSION_SECRET`. Exemplo em `.env.example`; o `.env` não vai para o git nem para a imagem.

## Mocks e estado da integração

A Fase 11a deixou as telas sobre fixtures; a 11b troca por chamadas à API real e implementa o login pelo BFF.

- `src/infra/mocks/`: sessão mock no `localStorage`, personas e cenários (`mockActionError`, `useScenario`).
- `src/modules/<m>/fixtures/`: dados fictícios por módulo, e os stores em `modules/<m>/hooks/`.
- `src/presentation/dev/dev-toolbar.tsx`: seletor de persona e cenário; só renderiza fora de produção.
- Só `identity` (`Me`, `ProvisionMe`) e `organizations` (`OrganizationMember`) têm `graphql/` e `services/`, ainda sem tela.
- **`docs/integration-points.md`** lista, ponto a ponto, o que é fachada e qual operação da API substitui cada um.
- `docs/design-direction.md` tem as decisões de design e o tom dos textos.

## UI e skills

- Componentes do shadcn em `src/shared/components/ui/` (`components.json`, estilo `base-nova`). Alguns foram
  customizados e têm um aviso no topo do arquivo (`badge`, `breadcrumb`, `dialog`, `select`, `sheet`, `sidebar`,
  `skeleton`, `spinner`): **não rode `npx shadcn add <componente>` por cima deles**. Veja o diff antes
  (`npx shadcn add <componente> --dry-run --diff`).
- Skills instaladas em `.claude/skills/`: `shadcn` (adicionar e compor componentes), `frontend-design` (direção visual)
  e `web-design-guidelines` (revisão de UI e acessibilidade). Os textos da interface são em português do Brasil.
