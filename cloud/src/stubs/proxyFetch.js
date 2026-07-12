# No-op proxy fetch for Cloudflare Workers (global fetch already works at the edge).
export function patchGlobalFetch() {}
export default { patchGlobalFetch };
