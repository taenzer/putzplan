import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The app is fully authenticated and dynamic, so we use classic dynamic
  // rendering instead of Cache Components / partial prerendering.
  cacheComponents: false,
  // Self-contained server bundle for the Docker image.
  output: "standalone",
  // Blocks, members and settings were merged into the central "manage" page,
  // the next-round preview and the pauses into the "plan" page; keep old
  // links and installed-PWA history working.
  async redirects() {
    return [
      { source: "/h/:householdId/preview", destination: "/h/:householdId/plan", permanent: false },
      { source: "/h/:householdId/pauses", destination: "/h/:householdId/plan", permanent: false },
      { source: "/h/:householdId/config", destination: "/h/:householdId/manage", permanent: false },
      { source: "/h/:householdId/members", destination: "/h/:householdId/manage?tab=members", permanent: false },
      { source: "/h/:householdId/settings", destination: "/h/:householdId/manage?tab=settings", permanent: false },
    ];
  },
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
