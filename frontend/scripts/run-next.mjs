import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";

const { loadEnvConfig } = nextEnv;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
loadEnvConfig(rootDir);

const [cmd = "dev", ...extraArgs] = process.argv.slice(2);
const nextBin = path.resolve(rootDir, "node_modules/next/dist/bin/next");

const child = spawn(process.execPath, [nextBin, cmd, "frontend", ...extraArgs], {
  cwd: rootDir,
  env: process.env,
  stdio: "inherit",
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 0);
});
