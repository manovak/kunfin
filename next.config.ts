import type { NextConfig } from "next";

// Browser security headers on every response (docs/security.md). The Content Security Policy needs a nonce per
// request, so proxy.ts sets it.
const securityHeaders = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The license and the guide are shown in the app (lib/about.ts and lib/wiki.ts read them at runtime), and the
  // server runs the database's migrations when it starts (lib/db/migrate.ts), and the demo loads its photos
  // (lib/data/demo.ts): ship the files with every route, in a standalone or Docker build alike.
  outputFileTracingIncludes: { "/*": ["./LICENSE", "./wiki/**/*.md", "./db/migrations/*.sql", "./demo/photos/*.jpg"] },
  headers: async () => [{ source: "/(.*)", headers: securityHeaders }],
  // Manage became Settings: an old bookmark lands on its properties.
  redirects: async () => [{ source: "/manage", destination: "/settings/properties", permanent: false }],
  // No cacheComponents: every page here is per-user and private, so nothing should be cached across requests.
  // Tailwind comes in through postcss.config.mjs.
};

export default nextConfig;
