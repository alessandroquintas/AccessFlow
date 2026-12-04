import { config } from 'dotenv';
import { InvalidEnvironmentError, validateEnv } from './env.validation';

/**
 * Importado antes de tudo no main.ts: o ConfigModule valida o ambiente
 * quando o AppModule é carregado, e a falha sairia como pilha de exceção.
 * Aqui a falha vira só a lista de variáveis com problema (sem valores) e
 * exit 1. O .env é lido como o ConfigModule faria; variáveis já definidas
 * no processo têm precedência.
 */
config({ quiet: true });

try {
  validateEnv(process.env);
} catch (error) {
  if (!(error instanceof InvalidEnvironmentError)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}
