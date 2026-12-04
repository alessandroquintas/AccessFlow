import type { ApolloServerPlugin } from '@apollo/server';
import {
  ComplexityEstimator,
  fieldExtensionsEstimator,
  getComplexity,
  simpleEstimator,
} from 'graphql-query-complexity';
import { clampPageSize } from '../pagination/page-size';
import { queryLimitError } from './query-limit.error';

/**
 * Campo de lista paginada (tem o argumento `first`): o custo dos filhos é
 * multiplicado pelo tamanho da página pedido, de 1 a 50, ou 50 se ausente
 * (o pior caso). Assim, listas aninhadas se multiplicam: 50 × 50 custa
 * milhares, e não dezenas. Os demais campos custam 1 mais os filhos.
 */
export const paginationEstimator: ComplexityEstimator = ({
  field,
  args,
  childComplexity,
}) => {
  if (!field.args.some((argument) => argument.name === 'first')) return;

  const pageSize = clampPageSize(args.first as number | null | undefined, {
    fallback: 50,
  });
  return 1 + childComplexity * pageSize;
};

/**
 * Plugin do Apollo que recusa operações acima de `maximumComplexity`. É
 * plugin, e não regra de validação, porque o cálculo precisa das variáveis
 * da requisição. Cada campo custa 1; listas paginadas multiplicam o custo dos
 * filhos pelo tamanho da página (ver paginationEstimator).
 * O custo real só aparece no erro como número, nunca a consulta.
 */
export function complexityLimitPlugin(
  maximumComplexity: number,
): ApolloServerPlugin {
  return {
    async requestDidStart() {
      return {
        async didResolveOperation({ request, document, schema }) {
          const complexity = getComplexity({
            schema,
            query: document,
            variables: request.variables,
            operationName: request.operationName,
            estimators: [
              fieldExtensionsEstimator(),
              paginationEstimator,
              simpleEstimator({ defaultComplexity: 1 }),
            ],
          });

          if (complexity > maximumComplexity) {
            throw queryLimitError(
              'QUERY_TOO_COMPLEX',
              `A consulta tem complexidade ${complexity}; o máximo é ${maximumComplexity}.`,
            );
          }
        },
      };
    },
  };
}
