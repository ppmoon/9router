#!/usr/bin/env node
/**
 * On Workers Builds (WORKERS_CI=1), wrap the wrangler binary so
 * `npx wrangler deploy` first resolves real D1 IDs, then deploys.
 * Local development is left untouched.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

if (!process.env.WORKERS_CI && process.env.CF_WRAP_WRANGLER !== "1") {
  process.exit(0);
}

let wranglerPkg;
try {
  wranglerPkg = path.dirname(require.resolve("wrangler/package.json"));
} catch {
  console.warn("[cf-wrap] wrangler not installed; skip wrap");
  process.exit(0);
}

const binPath = path.join(wranglerPkg, "bin", "wrangler.js");
const realPath = path.join(wranglerPkg, "bin", "wrangler.real.js");

if (!fs.existsSync(binPath)) {
  console.warn("[cf-wrap] wrangler bin missing; skip wrap");
  process.exit(0);
}

// Already wrapped
if (fs.existsSync(realPath)) {
  process.exit(0);
}

fs.copyFileSync(binPath, realPath);

const wrapper = `#!/usr/bin/env node
const { spawnSync } = require("child_process");
const path = require("path");

const args = process.argv.slice(2);
const isDeploy =
  args[0] === "deploy" ||
  (args[0] === "versions" && args[1] === "upload");

if (isDeploy) {
  const prepare = path.join(${JSON.stringify(root)}, "scripts", "cf-prepare-bindings.mjs");
  const prep = spawnSync(process.execPath, [prepare], {
    stdio: "inherit",
    env: process.env,
  });
  if (prep.status !== 0) process.exit(prep.status || 1);
}

const real = path.join(__dirname, "wrangler.real.js");
const result = spawnSync(process.execPath, [real, ...args], {
  stdio: "inherit",
  env: process.env,
});
process.exit(result.status == null ? 1 : result.status);
`;

fs.writeFileSync(binPath, wrapper, { mode: 0o755 });
console.log("[cf-wrap] Wrapped wrangler for Workers CI deploy");
