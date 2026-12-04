import { afterEach, describe, expect, it, vi } from 'vitest';
import { JsonConsoleLogger } from '@/shared/infrastructure/logging/json-console-logger';
import { AsyncLocalRequestContext } from '@/shared/infrastructure/request-context/async-local-request-context';

describe('JsonConsoleLogger', () => {
  afterEach(() => vi.restoreAllMocks());

  function capture(work: () => void): Record<string, unknown>[] {
    const lines: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    work();
    return lines.map((line) => JSON.parse(line) as Record<string, unknown>);
  }

  it('escreve uma linha JSON com nível, contexto e mensagem', () => {
    const [entry] = capture(() =>
      new JsonConsoleLogger().log('iniciou', 'Boot'),
    );

    expect(entry).toMatchObject({
      level: 'log',
      context: 'Boot',
      message: 'iniciou',
    });
    expect(entry).not.toHaveProperty('requestId');
  });

  it('inclui o requestId da requisição em andamento', () => {
    const context = new AsyncLocalRequestContext();
    const [entry] = capture(() =>
      context.run({ requestId: 'req-12345678' }, () =>
        new JsonConsoleLogger().warn('aviso', 'Ctx'),
      ),
    );

    expect(entry).toMatchObject({
      level: 'warn',
      requestId: 'req-12345678',
      message: 'aviso',
    });
  });

  it('tira o prefixo requestId= do NestLogger, que já virou campo', () => {
    const context = new AsyncLocalRequestContext();
    const [entry] = capture(() =>
      context.run({ requestId: 'req-12345678' }, () =>
        new JsonConsoleLogger().warn('requestId=req-12345678 aviso', 'Ctx'),
      ),
    );

    expect(entry.message).toBe('aviso');
  });

  it('o erro sai com a pilha, ainda numa linha só', () => {
    const [entry] = capture(() =>
      new JsonConsoleLogger().error('falhou', new Error('x').stack, 'Ctx'),
    );

    expect(entry).toMatchObject({ level: 'error', message: 'falhou' });
    expect(String(entry.stack)).toContain('Error: x');
  });
});
