import { describe, expect, it } from 'vitest';
import { buildSchema, parse, validate } from 'graphql';
import { depthLimitRule } from '@/shared/presentation/graphql/limits/depth-limit.rule';

const schema = buildSchema(`
  type Leaf { id: ID! }
  type Node { id: ID! child: Node leaf: Leaf }
  type Query { node: Node }
`);

function run(query: string, max: number) {
  return validate(schema, parse(query), [depthLimitRule(max)]);
}

describe('depthLimitRule', () => {
  it('aceita a consulta no limite', () => {
    expect(run('{ node { child { id } } }', 3)).toEqual([]);
  });

  it('recusa acima do limite com code BAD_REQUEST e reason QUERY_TOO_DEEP', () => {
    const [error] = run('{ node { child { child { id } } } }', 3);

    expect(error.extensions).toEqual({
      code: 'BAD_REQUEST',
      reason: 'QUERY_TOO_DEEP',
    });
    expect(error.message).toContain('profundidade 4');
  });

  it('segue fragmentos nomeados e inline', () => {
    const named = `
      query { node { ...A } }
      fragment A on Node { child { ...B } }
      fragment B on Node { child { id } }`;
    const inline = '{ node { ... on Node { child { child { id } } } } }';

    expect(run(named, 3)).toHaveLength(1);
    expect(run(named, 4)).toEqual([]);
    expect(run(inline, 3)).toHaveLength(1);
  });

  it('não conta __typename', () => {
    expect(run('{ node { child { __typename id } } }', 3)).toEqual([]);
  });

  it('não entra em laço com fragmentos cíclicos', () => {
    const cyclic = `
      query { node { ...A } }
      fragment A on Node { child { ...A } }`;

    expect(() => run(cyclic, 5)).not.toThrow();
  });
});
