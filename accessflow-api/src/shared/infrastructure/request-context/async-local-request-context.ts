import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import { RequestContextPort } from '@/shared/application/ports/request-context.port';

interface RequestContext {
  requestId: string;
}

/**
 * Um armazenamento só para o processo: o logger JSON, criado antes do
 * container de injeção, lê o mesmo contexto que o middleware abre.
 */
const storage = new AsyncLocalStorage<RequestContext>();

/** Id de correlação da requisição em andamento, se houver. */
export function currentRequestId(): string | undefined {
  return storage.getStore()?.requestId;
}

/** Contexto por requisição em AsyncLocalStorage: cada uma vê só o seu. */
@Injectable()
export class AsyncLocalRequestContext extends RequestContextPort {
  requestId(): string | undefined {
    return currentRequestId();
  }

  /** Executa `work` (e o que ele disparar) dentro do contexto informado. */
  run<T>(context: RequestContext, work: () => T): T {
    return storage.run(context, work);
  }
}
