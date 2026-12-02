import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The app is fully authenticated and dynamic, so we use classic dynamic
  // rendering instead of Cache Components / partial prerendering.
  cacheComponents: false,
  // Self-contained server bundle for the Docker image.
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
