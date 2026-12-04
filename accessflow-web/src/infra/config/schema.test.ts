import { describe, expect, it } from "vitest";
import { EnvError, parseServerEnv } from "./schema";

const valid = {
  NODE_ENV: "production",
  PORT: "3000",
  HOSTNAME: "0.0.0.0",
  APP_URL: "https://app.exemplo.com",
  API_INTERNAL_URL: "http://api:3333/graphql",
  COGNITO_DOMAIN: "https://auth.exemplo.com",
  COGNITO_ISSUER: "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_abc",
  COGNITO_CLIENT_ID: "client-id",
  SESSION_SECRET: "x".repeat(40),
};

function without(...keys: string[]) {
  return Object.fromEntries(Object.entries(valid).filter(([key]) => !keys.includes(key)));
}

function failure(source: Record<string, string | undefined>) {
  try {
    parseServerEnv(source);
  } catch (error) {
    return error as EnvError;
  }
  throw new Error("esperava falhar");
}

describe("parseServerEnv", () => {
  it("aceita a configuração completa e converte a porta", () => {
    expect(parseServerEnv(valid)).toMatchObject({ PORT: 3000, APP_URL: valid.APP_URL });
  });

  it("usa os padrões de NODE_ENV, PORT e HOSTNAME", () => {
    expect(parseServerEnv(without("NODE_ENV", "PORT", "HOSTNAME"))).toMatchObject({
      NODE_ENV: "development",
      PORT: 3000,
      HOSTNAME: "0.0.0.0",
    });
  });

  it("nomeia a variável que falta", () => {
    const error = failure(without("COGNITO_CLIENT_ID"));
    expect(error).toBeInstanceOf(EnvError);
    expect(error.variables).toEqual(["COGNITO_CLIENT_ID (ausente)"]);
  });

  it("trata variável vazia como ausente", () => {
    expect(failure({ ...valid, APP_URL: "" }).variables).toEqual(["APP_URL (ausente)"]);
  });

  it("recusa COGNITO_DOMAIN sem https", () => {
    expect(failure({ ...valid, COGNITO_DOMAIN: "http://auth.exemplo.com" }).variables).toEqual([
      "COGNITO_DOMAIN (inválida)",
    ]);
  });

  it("não mostra valores na mensagem", () => {
    const secret = "curto-e-secreto";
    const error = failure({ ...valid, SESSION_SECRET: secret, APP_URL: "valor-invalido" });
    expect(error.message).toContain("SESSION_SECRET (inválida)");
    expect(error.message).not.toContain(secret);
    expect(error.message).not.toContain("valor-invalido");
  });
});
