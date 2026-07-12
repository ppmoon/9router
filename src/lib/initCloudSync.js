import initializeCloudSync from "@/shared/services/initializeCloudSync";

let initialized = false;

export async function ensureCloudSyncInitialized() {
  if (initialized) return true;
  try {
    await initializeCloudSync();
    initialized = true;
  } catch (error) {
    console.error("[ServerInit] Error initializing cloud sync:", error);
  }
  return initialized;
}

export default ensureCloudSyncInitialized;
