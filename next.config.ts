import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Playwright ships native binaries and spawns browsers — never bundle it.
  serverExternalPackages: ["playwright", "playwright-core", "@playwright/test"],
};

export default nextConfig;
