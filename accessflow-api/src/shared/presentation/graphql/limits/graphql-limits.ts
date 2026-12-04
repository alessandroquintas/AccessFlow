/**
 * Limites das operações GraphQL.
 *
 * Complexidade: cada campo custa 1 e os filhos de uma lista paginada são
 * multiplicados pelo tamanho da página (50 se ausente). A consulta mais cara
 * do painel hoje (membros da organização, sem `first`) custa 601; o limite
 * deixa passar cerca de três listas desse tamanho na mesma requisição e
 * barra 50 × 50 aninhado e aliases em massa.
 */
export const GRAPHQL_MAX_DEPTH = 8;
export const GRAPHQL_MAX_COMPLEXITY = 2000;
