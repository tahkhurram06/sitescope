import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A small self-contained build, which is what the Docker image runs.
  output: "standalone",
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
