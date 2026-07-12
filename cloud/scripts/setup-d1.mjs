#!/usr/bin/env node
/**
 * Create Cloudflare KV + D1 resources and write IDs into wrangler.toml.
 * Must run under Node (see ensure-node.mjs).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "./ensure-node.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cloudRoot = path.resolve(__dirname, "..");
const wranglerPath = path.join(cloudRoot, "wrangler.toml");

function runWrangler(args) {
  const res = spawnSync("npx", ["--no-install", "wrangler", ...args], {
    cwd: cloudRoot,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (res.status !== 0) {
    const fallback = spawnSync("npx", ["wrangler", ...args], {
      cwd: cloudRoot,
      encoding: "utf8",
      shell: process.platform === "win32",
    });
    if (fallback.status !== 0) {
      throw new Error((fallback.stderr || fallback.stdout || res.stderr || "wrangler failed").trim());
    }
    return fallback.stdout || "";
  }
  return res.stdout || "";
}

function extractId(output, label) {
  // wrangler prints: id = "xxxxxxxx-...."  or  "id": "..."
  const patterns = [
    new RegExp(`${label}[^\\n]*id\\s*=\\s*"([^"]+)"`, "i"),
    /id\s*=\s*"([0-9a-f-]{36})"/i,
    /"id"\s*:\s*"([0-9a-f-]{36})"/i,
    /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i,
  ];
  for (const re of patterns) {
    const m = output.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

function patchToml(content, { kvId, d1Id }) {
  let next = content;
  if (kvId) {
    next = next.replace(
      /(\[\[kv_namespaces\]\][\s\S]*?id\s*=\s*")[^"]*(")/,
      `$1${kvId}$2`
    );
  }
  if (d1Id) {
    next = next.replace(
      /(\[\[d1_databases\]\][\s\S]*?database_id\s*=\s*")[^"]*(")/,
      `$1${d1Id}$2`
    );
  }
  return next;
}

const skipCreate = process.argv.includes("--skip-create");
const envKv = process.env.CLOUDFLARE_KV_NAMESPACE_ID || "";
const envD1 = process.env.CLOUDFLARE_D1_DATABASE_ID || "";

let toml = fs.readFileSync(wranglerPath, "utf8");
let kvId = envKv;
let d1Id = envD1;

if (!skipCreate) {
  if (!kvId) {
    console.log("Creating KV namespace KV...");
    const out = runWrangler(["kv", "namespace", "create", "KV"]);
    console.log(out.trim());
    kvId = extractId(out, "KV");
    if (!kvId) throw new Error("Could not parse KV namespace id from wrangler output");
  }

  if (!d1Id) {
    console.log("Creating D1 database proxy-db...");
    const out = runWrangler(["d1", "create", "proxy-db"]);
    console.log(out.trim());
    d1Id = extractId(out, "D1");
    if (!d1Id) throw new Error("Could not parse D1 database id from wrangler output");
  }
}

if (!kvId && !d1Id) {
  console.error("No IDs to write. Set CLOUDFLARE_KV_NAMESPACE_ID / CLOUDFLARE_D1_DATABASE_ID or omit --skip-create.");
  process.exit(1);
}

toml = patchToml(toml, { kvId, d1Id });
fs.writeFileSync(wranglerPath, toml);
console.log("Updated wrangler.toml:");
if (kvId) console.log(`  KV id = ${kvId}`);
if (d1Id) console.log(`  D1 database_id = ${d1Id}`);

if (d1Id && !process.argv.includes("--no-migrate")) {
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

console.log("Done. Next: npm run deploy");
