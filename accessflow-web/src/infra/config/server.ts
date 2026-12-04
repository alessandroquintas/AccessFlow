import "server-only";
import { parseServerEnv, type ServerEnv } from "./schema";

let cached: ServerEnv | undefined;

/**
 * Configuração do servidor, validada na primeira leitura (runtime) e nunca no
 * `next build`, que roda sem essas variáveis. O `server-only` quebra o build
 * se um client component importar este módulo.
 */
export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}
