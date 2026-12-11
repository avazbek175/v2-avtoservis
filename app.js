/*
 * cPanel "Application startup file".
 * The application remains TypeScript-first; tsx is a production dependency so
 * cPanel can start the existing server without a global Node/npm installation.
 */
const { spawn } = require("node:child_process");
const path = require("node:path");

const cli = path.join(__dirname, "node_modules", "tsx", "dist", "cli.mjs");
const entry = path.join(__dirname, "server", "src", "index.ts");
const child = spawn(process.execPath, [cli, entry], {
  cwd: __dirname,
  env: process.env,
  stdio: "inherit",
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
