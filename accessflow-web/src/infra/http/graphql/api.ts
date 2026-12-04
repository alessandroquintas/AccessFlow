import { GraphQLClient } from "graphql-request";

/**
 * O navegador nunca fala com a API: a chamada vai para o proxy do BFF, que
 * anexa o token e repassa para API_INTERNAL_URL (rota criada na Fase 11b).
 */
export const api = new GraphQLClient("/api/graphql");
