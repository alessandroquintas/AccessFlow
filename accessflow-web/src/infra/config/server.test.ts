import { afterEach, describe, expect, it, vi } from "vitest";

describe("getServerEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("só valida na primeira leitura, não ao importar", async () => {
    const { getServerEnv } = await import("./server");
    expect(() => getServerEnv()).toThrow(/Configuração de ambiente inválida/);
  });

  it("lê process.env e guarda o resultado", async () => {
    vi.stubEnv("APP_URL", "http://localhost:3000");
    vi.stubEnv("API_INTERNAL_URL", "http://localhost:3333/graphql");
    vi.stubEnv("COGNITO_DOMAIN", "https://auth.exemplo.com");
    vi.stubEnv("COGNITO_ISSUER", "https://cognito-idp.exemplo.com/pool");
    vi.stubEnv("COGNITO_CLIENT_ID", "client-id");
    vi.stubEnv("SESSION_SECRET", "x".repeat(32));
    const { getServerEnv } = await import("./server");
    expect(getServerEnv()).toBe(getServerEnv());
  });
});
