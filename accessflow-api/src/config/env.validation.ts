import { envSchema, Env } from './env.schema';

/** Ambiente inválido. A mensagem lista as variáveis, nunca os valores. */
export class InvalidEnvironmentError extends Error {}

export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `- ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new InvalidEnvironmentError(
      `Variáveis de ambiente inválidas:\n${issues}`,
    );
  }

  return result.data;
}
