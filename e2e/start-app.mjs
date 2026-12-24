/** Starts the built app with the e2e environment: node e2e/start-app.mjs [start|build|dev] [port] */
import { spawn } from "node:child_process";
import { E2E_ENV } from "./support/env.mjs";

const [command = "start", port = "3100"] = process.argv.slice(2);
const args = { build: ["build", "--webpack"], start: ["start", "-H", "127.0.0.1", "-p", port], dev: ["dev", "-H", "127.0.0.1", "-p", port] }[command];
const child = spawn(process.execPath, ["frontend/scripts/run-next.mjs", ...args], { stdio: "inherit", env: { ...process.env, ...E2E_ENV } });
child.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
