# 9Router Cloud Worker

Self-hosted Cloudflare Worker that stores machine config in **D1** and proxies `/v1/*` with the same routing engine as local 9Router.

> **Runtime: Node.js only.** Do not start this package with Bun — Wrangler / workerd often fail to boot (and D1 bindings break) under Bun. Use `npm` + Node ≥ 18.

## Setup

```bash
# From repo root (Node, not Bun)
npm install
cd cloud
npm install

# Login to Cloudflare
npm run login

# Create KV + D1, write IDs into wrangler.toml, apply schema
npm run setup:d1

# Local worker (uses local D1)
npm run d1:migrate:local
npm run dev

# Or deploy to Cloudflare
npm run deploy
```

From repo root you can also run:

```bash
npm run cloud:setup   # login helper docs + setup:d1
npm run cloud:dev     # Node-guarded wrangler dev
npm run cloud:deploy  # Node-guarded wrangler deploy
```

## Connect the dashboard

1. Copy your Worker URL (e.g. `https://9router.<subdomain>.workers.dev`).
2. Dashboard → **Endpoint** → **Cloud Worker** → paste URL → **Save** → **Enable**.
3. Enabling syncs providers/keys/aliases/combos into the Worker’s **D1** `machines` table via `POST /sync/:machineId`.

Env overrides (local Next app):

```bash
CLOUD_URL=https://9router.your-subdomain.workers.dev
NEXT_PUBLIC_CLOUD_URL=https://9router.your-subdomain.workers.dev
```

## D1 schema

See `migrations/0001_init.sql` — table `machines (machineId, data, updatedAt)`.

## Cloudflare Workers Builds (Git deploy)

Workers Builds defaults to the **repo root**. A root `wrangler.toml` points at `cloud/src/index.js`
so `npx wrangler deploy` works without changing dashboard settings.

Recommended dashboard settings (Worker → Settings → Build):

| Setting | Value |
| --- | --- |
| Root directory | `cloud` *(preferred)* **or** empty/`/` with the root `wrangler.toml` |
| Build command | *(empty)* — `postinstall` wraps wrangler on Workers CI |
| Deploy command | `npx wrangler deploy` *(or `npm run workers:deploy`)* |
| Non-production deploy | `npx wrangler versions upload` |
| Build variable (optional) | `CLOUDFLARE_D1_DATABASE_ID=<uuid>` |

> Workers Builds was picking **Bun** when no lockfile is present. Prefer npm (`packageManager` is set). Do **not** use Bun for this Worker.

> Deploy failed previously with `KV namespace 'YOUR_KV_NAMESPACE_ID' is not valid` — **KV was removed** (unused). D1 placeholders are resolved automatically on CI via `scripts/cf-prepare-bindings.mjs`.
