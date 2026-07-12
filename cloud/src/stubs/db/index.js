// Re-export usage stubs so @/lib/db/* resolutions from open-sse don't pull Node SQLite.
export {
  saveRequestUsage,
  trackPendingRequest,
  appendRequestLog,
  saveRequestDetail,
  getUsageDb,
  getUsageHistory,
  getUsageStats,
  getRecentLogs,
} from "../usageDb.js";

export const statsEmitter = { on() {}, emit() {} };
export function getActiveRequests() { return []; }
export async function getChartData() { return []; }
export async function getRequestDetails() { return []; }
export async function getRequestDetailById() { return null; }
