#!/usr/bin/env node
/**
 * Create Cloudflare D1 and write database_id into wrangler.toml files.
 * Must run under Node (see ensure-node.mjs).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "./ensure-node.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cloudRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(cloudRoot, "..");
const tomls = [
  path.join(cloudRoot, "wrangler.toml"),
  path.join(repoRoot, "wrangler.toml"),
];

function runWrangler(args) {
  const res = spawnSync("npx", ["wrangler", ...args], {
    cwd: cloudRoot,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (res.status !== 0) {
    throw new Error((res.stderr || res.stdout || "wrangler failed").trim());
  }
  return res.stdout || "";
}

function extractId(output) {
  const m = output.match(
    /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
  );
  return m?.[1] || null;
}

function patchToml(filePath, d1Id) {
  if (!fs.existsSync(filePath)) return;
  let next = fs.readFileSync(filePath, "utf8");
  next = next.replace(
    /(database_id\s*=\s*")[^"]*(")/,
    `$1${d1Id}$2`
  );
  // Drop unused KV blocks if present
  next = next.replace(/\n?\[\[kv_namespaces\]\][\s\S]*?(?=\n\[\[|\n\[|$)/g, "\n");
  fs.writeFileSync(filePath, next);
  console.log(`Updated ${path.relative(repoRoot, filePath)}`);
}

const skipCreate = process.argv.includes("--skip-create");
let d1Id = process.env.CLOUDFLARE_D1_DATABASE_ID || "";

if (!skipCreate && !d1Id) {
  console.log("Creating D1 database proxy-db...");
  const out = runWrangler(["d1", "create", "proxy-db"]);
  console.log(out.trim());
  d1Id = extractId(out);
  if (!d1Id) throw new Error("Could not parse D1 database id from wrangler output");
}

if (!d1Id) {
  console.error("No D1 id. Set CLOUDFLARE_D1_DATABASE_ID or omit --skip-create.");
  process.exit(1);
}

for (const file of tomls) patchToml(file, d1Id);
console.log(`D1 database_id = ${d1Id}`);

if (!process.argv.includes("--no-migrate")) {
  console.log("Applying D1 migration (remote)...");
  const migrateOut = runWrangler([
    "d1",
    "execute",
    "proxy-db",
    "--remote",
    "--file=./migrations/0001_init.sql",
  ]);
  console.log(migrateOut.trim() || "Migration applied.");
}

console.log("Done. Next: npm run deploy (from cloud/) or push to trigger Workers Builds");
