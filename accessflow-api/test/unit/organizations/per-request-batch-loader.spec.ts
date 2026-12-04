import { describe, expect, it, vi } from 'vitest';
import { PerRequestBatchLoader } from '@/modules/organizations/presentation/graphql/resolvers/per-request-batch-loader';

describe('PerRequestBatchLoader', () => {
  const load = () =>
    vi.fn(async (keys: string[]) => new Map(keys.map((k) => [k, k.length])));

  it('junta num só loadMany as chaves pedidas na mesma resposta', async () => {
    const loadMany = load();
    const sut = new PerRequestBatchLoader(loadMany, 0);
    const context = {};

    const values = await Promise.all([
      sut.get(context, 'a'),
      sut.get(context, 'bb'),
      sut.get(context, 'ccc'),
    ]);

    expect(values).toEqual([1, 2, 3]);
    expect(loadMany).toHaveBeenCalledTimes(1);
    expect(loadMany).toHaveBeenCalledWith(['a', 'bb', 'ccc']);
  });

  it('chaves pedidas em momentos diferentes, mas antes do setImmediate, ainda entram juntas', async () => {
    const loadMany = load();
    const sut = new PerRequestBatchLoader(loadMany, 0);
    const context = {};

    const first = sut.get(context, 'a');
    await Promise.resolve();
    await new Promise((resolve) => process.nextTick(resolve));
    const second = sut.get(context, 'bb');
    await Promise.all([first, second]);

    expect(loadMany).toHaveBeenCalledTimes(1);
  });

  it('guarda o resultado pela requisição; outra requisição consulta de novo', async () => {
    const loadMany = load();
    const sut = new PerRequestBatchLoader(loadMany, 0);
    const context = {};

    await sut.get(context, 'a');
    await sut.get(context, 'a');
    await sut.get({}, 'a');

    expect(loadMany).toHaveBeenCalledTimes(2);
  });

  it('chave sem linha vale o valor vazio', async () => {
    const sut = new PerRequestBatchLoader(async () => new Map(), 0);

    expect(await sut.get({}, 'sem-linha')).toBe(0);
  });

  it('se o loadMany falhar, todos os pedidos da leva falham', async () => {
    const sut = new PerRequestBatchLoader(async () => {
      throw new Error('banco fora');
    }, 0);
    const context = {};

    const results = await Promise.allSettled([
      sut.get(context, 'a'),
      sut.get(context, 'b'),
    ]);

    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
  });
});
