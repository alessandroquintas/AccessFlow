import { ConsoleLogger } from '@nestjs/common';
import { currentRequestId } from '@/shared/infrastructure/request-context/async-local-request-context';

/** O prefixo que o NestLogger põe na mensagem; no JSON vira o campo. */
const REQUEST_ID_PREFIX = /^requestId=\S+ /;

/**
 * Logger de produção: uma linha JSON por evento (`level`, `timestamp`,
 * `context`, `message`, `stack` quando há erro) mais o `requestId` da
 * requisição em andamento. Fora de uma requisição (boot, shutdown) o campo
 * não existe. Usa o formato JSON nativo do ConsoleLogger do Nest.
 */
export class JsonConsoleLogger extends ConsoleLogger {
  constructor() {
    super({ json: true, colors: false });
  }

  protected getJsonLogObject(
    message: unknown,
    options: Parameters<ConsoleLogger['getJsonLogObject']>[1],
  ): ReturnType<ConsoleLogger['getJsonLogObject']> & { requestId?: string } {
    const entry = super.getJsonLogObject(message, options);
    const requestId = currentRequestId();

    const text =
      typeof entry.message === 'string'
        ? entry.message.replace(REQUEST_ID_PREFIX, '')
        : entry.message;
    const clean = { ...entry, message: text };
    return requestId ? { ...clean, requestId } : clean;
  }
}
