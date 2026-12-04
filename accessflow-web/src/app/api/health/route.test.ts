import { describe, expect, it, vi } from "vitest";

// `connection()` só funciona dentro de uma requisição do Next.
vi.mock("next/server", () => ({ connection: async () => {} }));

import { GET } from "./route";

describe("GET /api/health", () => {
  it("responde 200 com status ok, sem cache e sem depender de nada", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
