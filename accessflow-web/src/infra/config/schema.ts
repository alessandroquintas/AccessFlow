import { z } from "zod";

/**
 * Variáveis de ambiente do servidor, todas lidas em runtime (a mesma imagem
 * serve qualquer ambiente, então não existe NEXT_PUBLIC_*).
 */
export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOSTNAME: z.string().min(1).default("0.0.0.0"),
  /** URL pública do app (o CloudFront em produção). */
  APP_URL: z.url(),
  /** GraphQL da API pela rede interna, ex.: http://api:3333/graphql. */
  API_INTERNAL_URL: z.url(),
  /** Domínio do Hosted UI do Cognito, a URL completa com https. */
  COGNITO_DOMAIN: z.url({ protocol: /^https$/ }),
  COGNITO_ISSUER: z.url({ protocol: /^https$/ }),
  COGNITO_CLIENT_ID: z.string().min(1),
  /** Chave que criptografa o cookie de sessão. */
  SESSION_SECRET: z.string().min(32),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export class EnvError extends Error {
  constructor(readonly variables: string[]) {
    super(
      `Configuração de ambiente inválida. Variáveis com problema: ${variables.join(", ")}.`,
    );
    this.name = "EnvError";
  }
}

/**
 * Valida a configuração. O erro lista só os nomes das variáveis e nunca os
 * valores recebidos (SESSION_SECRET não pode ir parar num log).
 */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(
    // Variável vazia vale como ausente (é o que o ECS entrega quando falta o valor).
    Object.fromEntries(Object.entries(source).filter(([, value]) => value !== "")),
  );
  if (result.success) return result.data;

  const names = new Set(
    result.error.issues.map((issue) => {
      const name = String(issue.path[0] ?? "?");
      return source[name] ? `${name} (inválida)` : `${name} (ausente)`;
    }),
  );
  throw new EnvError([...names]);
}
