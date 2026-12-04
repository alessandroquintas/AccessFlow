import type { GraphQLFormattedError } from 'graphql';

export function formatGraphqlError(
  formatted: GraphQLFormattedError,
  requestId?: string,
): GraphQLFormattedError {
  const code = formatted.extensions?.code;

  if (!code || code === 'INTERNAL_SERVER_ERROR') {
    // O requestId é o que liga a resposta mascarada ao log com os detalhes.
    return {
      message: 'Erro interno do servidor.',
      extensions: {
        code: 'INTERNAL_SERVER_ERROR',
        ...(requestId && { requestId }),
      },
    };
  }

  const reason = formatted.extensions?.reason;

  return {
    message: formatted.message,
    path: formatted.path,
    extensions: {
      // O Apollo troca o code dos erros de regras de validação por
      // GRAPHQL_VALIDATION_FAILED. Quando a regra própria informa um reason
      // (QUERY_TOO_DEEP), a categoria do contrato volta a ser BAD_REQUEST.
      code:
        code === 'GRAPHQL_VALIDATION_FAILED' && reason ? 'BAD_REQUEST' : code,
      reason,
    },
  };
}
