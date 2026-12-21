import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A small self-contained build, which is what the Docker image runs.
  output: "standalone",
  // Loaded at run time rather than bundled: PGlite ships a WebAssembly file.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // Don't announce "X-Powered-By: Next.js" to everyone who asks.
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        // Everything except the Content-Security-Policy, which needs a fresh
        // nonce per request and so is set in src/proxy.ts.
        source: "/:path*",
        headers: [
          // Over https, browsers should never use plain http for this site again for a year.
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
