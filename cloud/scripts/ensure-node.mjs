#!/usr/bin/env node
/**
 * Wrangler / Cloudflare Workers tooling must run under Node.js.
 * Bun can break worker startup (miniflare/workerd IPC, D1 bindings).
 */
if (process.versions.bun) {
  console.error("[9router-cloud] Cloudflare Worker tooling requires Node.js, not Bun.");
  console.error("  Use: npm run cloud:dev   (or: cd cloud && npm run dev)");
  console.error(`  Detected Bun ${process.versions.bun}; switch to Node >= 18.`);
  process.exit(1);
}

const [maj] = process.versions.node.split(".").map(Number);
if (maj < 18) {
  console.error(`[9router-cloud] Node.js >= 18 required (found ${process.versions.node}).`);
  process.exit(1);
}
