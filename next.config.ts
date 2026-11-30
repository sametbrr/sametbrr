import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  // Self-contained server bundle for the Dokploy Docker image.
  output: "standalone",
  // content/ is read with fs at build time; keep it in the traced output too.
  outputFileTracingIncludes: { "/**": ["./content/**/*"] },
  poweredByHeader: false,
  // S7: defensive headers on every response. HSTS stays with Cloudflare (edge setting), so it is not repeated here.
  // Permissions-Policy only closes features the site never uses; fullscreen (arcade), wake lock,
  // picture-in-picture and web share (Pato) stay allowed.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      { source: "/patates-cuvali", destination: "/pato", permanent: true },
      { source: "/en/patates-cuvali", destination: "/en/pato", permanent: true },
    ];
  },
  // app/global-not-found.tsx: the root layout lives under [lang], so unmatched URLs need their own 404.
  experimental: { globalNotFound: true },
};

export default nextConfig;
