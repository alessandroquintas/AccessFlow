import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/**
 * CSP de base, sem nonce: o nonce exige renderização dinâmica em todas as
 * rotas e é incompatível com o PPR, e o projeto usa `cacheComponents` e
 * `partialPrefetching`. Por isso `script-src` e `style-src` aceitam
 * 'unsafe-inline': o Next injeta scripts inline (bootstrap e dados do RSC) e o
 * next-themes injeta o script do tema. O resto fica fechado. O navegador só
 * fala com a própria origem (`/api/*`), então `connect-src` herda o 'self'.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
];

const nextConfig: NextConfig = {
  // Imagem enxuta: o build gera .next/standalone com só o que o servidor usa.
  output: "standalone",
  // O canto inferior esquerdo é do rodapé da sidebar (usuário e persona).
  devIndicators: { position: "bottom-right" },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
