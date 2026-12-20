import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A small self-contained build, which is what the Docker image runs.
  output: "standalone",
  // Loaded at run time rather than bundled: PGlite ships a WebAssembly file.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
