import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const configDir = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(configDir, "../../.env");

if (existsSync(rootEnvPath)) {
  const proc = process as NodeJS.Process & {
    loadEnvFile?: (filePath?: string) => void;
  };
  proc.loadEnvFile?.(rootEnvPath);
}

const nextConfig: NextConfig = {
  transpilePackages: ["@viora/db", "@viora/engine"],
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],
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
