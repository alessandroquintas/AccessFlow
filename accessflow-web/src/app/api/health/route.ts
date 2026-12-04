import { connection } from "next/server";

/**
 * Liveness do ALB. Não depende da API nem da sessão: o web não pode sair do ar
 * porque a API caiu.
 */
export async function GET() {
  // Sem isso o handler seria prerenderizado no build e responderia do cache.
  await connection();
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
