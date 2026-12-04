import { ASTNode, GraphQLError } from 'graphql';

/**
 * Consulta recusada por tamanho. Segue o contrato do GraphQL: `code` é a
 * categoria (BAD_REQUEST) e `reason` o código do domínio. A mensagem diz o
 * limite, não a consulta.
 */
export function queryLimitError(
  reason: 'QUERY_TOO_DEEP' | 'QUERY_TOO_COMPLEX',
  message: string,
  nodes?: ReadonlyArray<ASTNode>,
): GraphQLError {
  return new GraphQLError(message, {
    nodes,
    extensions: { code: 'BAD_REQUEST', reason },
  });
}
