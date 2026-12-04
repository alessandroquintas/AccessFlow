import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import type { GraphQLSchema } from 'graphql';
import {
  fieldExtensionsEstimator,
  getComplexity,
  simpleEstimator,
} from 'graphql-query-complexity';
import { paginationEstimator } from '@/shared/presentation/graphql/limits/complexity-limit.plugin';
import { GRAPHQL_MAX_COMPLEXITY } from '@/shared/presentation/graphql/limits/graphql-limits';
import { PANEL_QUERIES } from '@test/fixtures/panel-queries';

// graphql-query-complexity carrega a versão CJS do graphql; o schema precisa
// vir da mesma instância, senão o graphql recusa o objeto ("another realm").
const { buildSchema, parse } = createRequire(__filename)(
  'graphql',
) as typeof import('graphql');

function cost(
  schema: GraphQLSchema,
  query: string,
  variables: Record<string, unknown> = {},
): number {
  return getComplexity({
    schema,
    query: parse(query),
    variables,
    estimators: [
      fieldExtensionsEstimator(),
      paginationEstimator,
      simpleEstimator({ defaultComplexity: 1 }),
    ],
  });
}

describe('paginationEstimator', () => {
  const nested = buildSchema(`
    type Member { id: ID! name: String! }
    type MemberConnection { nodes: [Member!]! }
    type Org { id: ID! members(first: Int): MemberConnection! }
    type OrgConnection { nodes: [Org!]! }
    type Query { orgs(first: Int): OrgConnection! me: Member }
  `);

  it('multiplica os filhos pelo tamanho da página pedido', () => {
    // members: 1 + nodes(1 + 2) * 20 = 61; org: 62; nodes: 63; orgs: 1 + 63 * 10.
    expect(
      cost(
        nested,
        '{ orgs(first: 10) { nodes { id members(first: 20) { nodes { id name } } } } }',
      ),
    ).toBe(631);
  });

  it('usa 50 quando o argumento falta e limita a 50', () => {
    const base = cost(nested, '{ orgs { nodes { id } } }');
    expect(base).toBe(1 + 2 * 50);
    expect(cost(nested, '{ orgs(first: 9999) { nodes { id } } }')).toBe(base);
    expect(
      cost(nested, 'query($n: Int) { orgs(first: $n) { nodes { id } } }', {
        n: 5,
      }),
    ).toBe(1 + 2 * 5);
  });

  it('50 × 50 aninhado passa muito do limite', () => {
    expect(
      cost(
        nested,
        '{ orgs(first: 50) { nodes { id members(first: 50) { nodes { id name } } } } }',
      ),
    ).toBeGreaterThan(GRAPHQL_MAX_COMPLEXITY);
  });

  it('campos sem paginação custam 1 mais os filhos', () => {
    expect(cost(nested, '{ me { id name } }')).toBe(3);
  });
});

const PANEL_VARIABLES = { organizationId: 'org-1', input: { name: 'Ana' } };

describe('queries do painel', () => {
  const schema = buildSchema(readFileSync('src/graphql/schema.gql', 'utf8'));

  it.each(Object.entries(PANEL_QUERIES))(
    '%s cabe no limite com folga',
    (_name, query) => {
      expect(cost(schema, query, PANEL_VARIABLES)).toBeLessThanOrEqual(
        GRAPHQL_MAX_COMPLEXITY / 3,
      );
    },
  );

  it('a mais cara é a de membros, sem first (601)', () => {
    const costs = Object.values(PANEL_QUERIES).map((q) =>
      cost(schema, q, PANEL_VARIABLES),
    );
    expect(Math.max(...costs)).toBe(601);
  });
});
