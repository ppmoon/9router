#!/usr/bin/env node
/**
 * Resolve real Cloudflare D1 (and optional KV) IDs before wrangler deploy.
 * Used on Workers Builds where wrangler.toml may still contain placeholders.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const PLACEHOLDER_RE = /YOUR_[A-Z0-9_]+|local-proxy-db/i;

function runWrangler(args, { allowFail = false } = {}) {
  const res = spawnSync("npx", ["wrangler", ...args], {
    cwd: root,
    encoding: "utf8",
    shell: process.platform === "win32",
    env: process.env,
  });
  if (res.status !== 0 && !allowFail) {
    const msg = (res.stderr || res.stdout || "wrangler failed").trim();
    throw new Error(msg.slice(0, 2000));
  }
  return {
    ok: res.status === 0,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
  };
}

function extractUuid(text) {
  const m = String(text).match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
  );
  return m ? m[0] : null;
}

function listD1() {
  const { stdout, stderr, ok } = runWrangler(["d1", "list", "--json"], {
    allowFail: true,
  });
  const raw = stdout || stderr;
  if (!ok) return [];
  try {
    const parsed = JSON.parse(raw.trim().split("\n").filter(Boolean).at(-1) || raw);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.result)) return parsed.result;
    if (Array.isArray(parsed?.databases)) return parsed.databases;
  } catch {
    // fall through — non-JSON table output
  }
  return [];
}

function ensureD1(databaseName) {
  const fromEnv = process.env.CLOUDFLARE_D1_DATABASE_ID?.trim();
  if (fromEnv && !PLACEHOLDER_RE.test(fromEnv)) return fromEnv;

  const listed = listD1();
  const existing = listed.find(
    (d) => d.name === databaseName || d.database_name === databaseName
  );
  if (existing?.uuid || existing?.id) return existing.uuid || existing.id;

  console.log(`[cf-prepare] Creating D1 database "${databaseName}"...`);
  const { stdout, stderr } = runWrangler(["d1", "create", databaseName]);
  const id = extractUuid(`${stdout}\n${stderr}`);
  if (!id) {
    throw new Error(
      `Could not parse D1 id after create. Output:\n${stdout}\n${stderr}`
    );
  }
  return id;
}

function patchToml(filePath, { d1Id, removeKv }) {
  if (!fs.existsSync(filePath)) return false;
  let text = fs.readFileSync(filePath, "utf8");
  let changed = false;

  if (removeKv && text.includes("[[kv_namespaces]]")) {
    text = text.replace(/\n?\[\[kv_namespaces\]\][\s\S]*?(?=\n\[\[|\n\[|$)/g, "\n");
    changed = true;
  }

  if (d1Id) {
    const next = text.replace(
      /(database_id\s*=\s*")[^"]*(")/,
      `$1${d1Id}$2`
    );
    if (next !== text) {
      text = next;
      changed = true;
    }
  }

  if (changed) {
    fs.writeFileSync(filePath, text);
    console.log(`[cf-prepare] Updated ${path.relative(root, filePath)}`);
  }
  return changed;
}

function migrateRemote(databaseName) {
  const migration = path.join(root, "cloud/migrations/0001_init.sql");
  if (!fs.existsSync(migration)) return;
  console.log(`[cf-prepare] Applying D1 migration on remote "${databaseName}"...`);
  runWrangler(
    ["d1", "execute", databaseName, "--remote", `--file=${migration}`],
    { allowFail: true }
  );
}

function main() {
  const databaseName = process.env.CLOUDFLARE_D1_DATABASE_NAME || "proxy-db";
  const rootToml = path.join(root, "wrangler.toml");
  const cloudToml = path.join(root, "cloud/wrangler.toml");

  const rootText = fs.existsSync(rootToml)
    ? fs.readFileSync(rootToml, "utf8")
    : "";
  const needsD1 =
    PLACEHOLDER_RE.test(rootText.match(/database_id\s*=\s*"([^"]+)"/)?.[1] || "") ||
    !/database_id\s*=\s*"[0-9a-f-]{36}"/i.test(rootText);

  let d1Id = process.env.CLOUDFLARE_D1_DATABASE_ID?.trim() || "";
  if (!d1Id || PLACEHOLDER_RE.test(d1Id) || needsD1) {
    d1Id = ensureD1(databaseName);
  }

  console.log(`[cf-prepare] Using D1 ${databaseName} id=${d1Id}`);
  patchToml(rootToml, { d1Id, removeKv: true });
  patchToml(cloudToml, { d1Id, removeKv: true });
  migrateRemote(databaseName);
}

main();
