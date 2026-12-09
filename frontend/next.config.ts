import path from "node:path";
import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";

// Load environment variables from workspace root `.env`
loadEnvConfig(path.resolve(__dirname, ".."));

const nextConfig: NextConfig = {
  experimental: {
    cpus: 1,
    externalDir: true,
    turbopackFileSystemCacheForDev: false,
  },
};

export default nextConfig;
