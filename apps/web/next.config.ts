import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const monorepoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const isDockerBuild = process.env.DOCKER_BUILD === "1";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@automon/auth",
    "@automon/config",
    "@automon/contracts",
    "@automon/database",
    "@automon/domain",
    "@automon/logger",
  ],
  output: isDockerBuild ? "standalone" : undefined,
  outputFileTracingRoot: monorepoRoot,
  serverExternalPackages: ["postgres", "pino", "better-auth"],
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
