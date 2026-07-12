"use client";

import { useState, useEffect, useCallback } from "react";
import PropTypes from "prop-types";
import { Button, Input, Modal } from "@/shared/components";

const DEFAULT_CLOUD_URL = process.env.NEXT_PUBLIC_CLOUD_URL || "";

async function postCloudAction(action, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("/api/sync/cloud", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (error) {
    if (error?.name === "AbortError") {
      return { ok: false, status: 408, data: { error: "Cloud request timeout" } };
    }
    return { ok: false, status: 500, data: { error: error.message || "Cloud request failed" } };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Cloudflare Worker (D1) row for the Endpoint page.
 * Syncs local providers/keys into the Worker’s D1 database.
 */
export default function CloudWorkerSection({ onKeysChanged }) {
  const [cloudEnabled, setCloudEnabled] = useState(false);
  const [cloudUrl, setCloudUrl] = useState(DEFAULT_CLOUD_URL);
  const [cloudUrlInput, setCloudUrlInput] = useState(DEFAULT_CLOUD_URL);
  const [cloudUrlSaving, setCloudUrlSaving] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [syncStep, setSyncStep] = useState("");
  const [cloudStatus, setCloudStatus] = useState(null);
  const [setupStatus, setSetupStatus] = useState(null);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [showEnableModal, setShowEnableModal] = useState(false);
  const [showDisableModal, setShowDisableModal] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const res = await fetch("/api/settings");
      if (!res.ok) return;
      const data = await res.json();
      setCloudEnabled(!!data.cloudEnabled);
      const url = data.cloudUrl || DEFAULT_CLOUD_URL;
      setCloudUrl(url);
      setCloudUrlInput(url);
    } catch (e) {
      console.log("Error loading cloud settings:", e);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSaveCloudUrl = async () => {
    const trimmed = cloudUrlInput.trim().replace(/\/v1\/?$/, "").replace(/\/+$/, "");
    if (!trimmed) return;
    setCloudUrlSaving(true);
    setSetupStatus(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cloudUrl: trimmed }),
      });
      if (res.ok) {
        setCloudUrl(trimmed);
        setCloudUrlInput(trimmed);
        setSetupStatus({ type: "success", message: "Worker URL saved" });
      } else {
        setSetupStatus({ type: "error", message: "Failed to save Worker URL" });
      }
    } catch (error) {
      setSetupStatus({ type: "error", message: error.message });
    } finally {
      setCloudUrlSaving(false);
    }
  };

  const handleCheckCloud = async () => {
    if (!cloudUrl) return;
    setCloudSyncing(true);
    setSetupStatus(null);
    try {
      const { ok, data } = await postCloudAction("check", 8000);
      if (ok) setSetupStatus({ type: "success", message: data.message || "Worker is running" });
      else setSetupStatus({ type: "error", message: data.error || "Check failed" });
    } catch {
      setSetupStatus({ type: "error", message: "Cannot reach worker" });
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleEnableCloud = async () => {
    setCloudSyncing(true);
    setSyncStep("syncing");
    try {
      const { ok, data } = await postCloudAction("enable");
      if (ok) {
        setSyncStep("verifying");
        setCloudEnabled(true);
        setCloudStatus({
          type: data.verified ? "success" : "warning",
          message: data.verified
            ? "Cloud Worker connected (D1 synced)"
            : data.verifyError || "Connected but verification failed",
        });
        setShowEnableModal(false);
        if (data.createdKey && onKeysChanged) await onKeysChanged();
      } else {
        setCloudStatus({ type: "error", message: data.error || "Failed to enable cloud" });
      }
    } catch (error) {
      setCloudStatus({ type: "error", message: error.message });
    } finally {
      setCloudSyncing(false);
      setSyncStep("");
    }
  };

  const handleConfirmDisable = async () => {
    setCloudSyncing(true);
    setSyncStep("syncing");
    try {
      await postCloudAction("sync");
      setSyncStep("disabling");
      const { ok, data } = await postCloudAction("disable");
      if (ok) {
        setCloudEnabled(false);
        setCloudStatus({ type: "success", message: "Cloud Worker disabled" });
        setShowDisableModal(false);
      } else {
        setCloudStatus({ type: "error", message: data.error || "Failed to disable cloud" });
      }
    } catch {
      setCloudStatus({ type: "error", message: "Failed to disable cloud" });
    } finally {
      setCloudSyncing(false);
      setSyncStep("");
    }
  };

  const handleSyncCloud = async () => {
    if (!cloudEnabled) return;
    setCloudSyncing(true);
    try {
      const { ok, data } = await postCloudAction("sync");
      if (ok) setCloudStatus({ type: "success", message: "Synced to D1 successfully" });
      else setCloudStatus({ type: "error", message: data.error });
    } catch (error) {
      setCloudStatus({ type: "error", message: error.message });
    } finally {
      setCloudSyncing(false);
    }
  };

  const cloudEndpoint = cloudUrl ? `${cloudUrl.replace(/\/+$/, "")}/v1` : "";

  return (
    <>
      <div className="flex items-center gap-2">
        <span
          className={`text-xs font-mono px-1.5 py-0.5 rounded shrink-0 min-w-[88px] text-center ${
            cloudEnabled ? "bg-primary/10 text-primary" : "bg-surface-2 text-text-muted"
          }`}
        >
          Cloud
        </span>
        {cloudEnabled && cloudEndpoint ? (
          <>
            <Input value={cloudEndpoint} readOnly className="flex-1 font-mono text-sm" />
            <Button
              size="sm"
              variant="secondary"
              icon="sync"
              onClick={handleSyncCloud}
              disabled={cloudSyncing}
              title="Sync to D1"
            >
              Sync
            </Button>
            <button
              onClick={() => setShowDisableModal(true)}
              className="p-2 hover:bg-red-500/10 rounded text-red-500 transition-colors shrink-0"
              title="Disable Cloud Worker"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px]">power_settings_new</span>
            </button>
          </>
        ) : (
          <>
            <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded border border-border bg-input text-sm text-text-muted truncate">
              {cloudUrl || "No Worker URL — Setup Cloudflare Worker + D1"}
            </div>
            <Button size="sm" variant="secondary" icon="settings" onClick={() => setShowSetupModal(true)}>
              Setup
            </Button>
            <Button
              size="sm"
              icon="cloud_upload"
              onClick={() => setShowEnableModal(true)}
              disabled={cloudSyncing || !cloudUrl}
            >
              Enable
            </Button>
          </>
        )}
      </div>

      {cloudStatus && (
        <div
          className={`mt-2 p-2 rounded text-sm ${
            cloudStatus.type === "success"
              ? "bg-green-500/10 text-green-600 dark:text-green-400"
              : cloudStatus.type === "warning"
                ? "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400"
                : "bg-red-500/10 text-red-600 dark:text-red-400"
          }`}
        >
          {cloudStatus.message}
        </div>
      )}

      <Modal
        isOpen={showSetupModal}
        title="Setup Cloudflare Worker (D1)"
        onClose={() => {
          setShowSetupModal(false);
          setSetupStatus(null);
        }}
      >
        <div className="flex flex-col gap-4">
          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
            <p className="text-xs text-blue-700 dark:text-blue-300">
              Deploy the Worker under <code className="font-semibold">cloud/</code> with Node + wrangler
              (not Bun), then paste the workers.dev URL. Config is stored in Cloudflare D1.
            </p>
          </div>
          <div>
            <p className="text-sm font-medium mb-2">Worker URL</p>
            <Input
              value={cloudUrlInput}
              onChange={(e) => setCloudUrlInput(e.target.value)}
              placeholder="https://9router.your-subdomain.workers.dev"
              className="font-mono text-sm"
            />
            <p className="text-xs text-text-muted mt-2">
              From repo root: <code className="text-xs bg-sidebar px-1 py-0.5 rounded">npm run cloud:setup</code> then{" "}
              <code className="text-xs bg-sidebar px-1 py-0.5 rounded">npm run cloud:deploy</code>
            </p>
          </div>
          {setupStatus && (
            <div
              className={`p-2 rounded text-sm ${
                setupStatus.type === "success"
                  ? "bg-green-500/10 text-green-600 dark:text-green-400"
                  : "bg-red-500/10 text-red-600 dark:text-red-400"
              }`}
            >
              {setupStatus.message}
            </div>
          )}
          <div className="flex gap-2">
            <Button
              onClick={handleSaveCloudUrl}
              fullWidth
              disabled={
                cloudUrlSaving ||
                !cloudUrlInput.trim() ||
                cloudUrlInput.trim().replace(/\/v1\/?$/, "").replace(/\/+$/, "") === cloudUrl
              }
            >
              {cloudUrlSaving ? "Saving..." : "Save"}
            </Button>
            <Button
              onClick={handleCheckCloud}
              variant="secondary"
              fullWidth
              disabled={cloudSyncing || !cloudUrl}
              icon="check_circle"
            >
              {cloudSyncing ? "Checking..." : "Check"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={showEnableModal} title="Enable Cloud Worker" onClose={() => setShowEnableModal(false)}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">
            Syncs providers, keys, aliases, and combos into the Worker’s D1 database so you can call{" "}
            <code className="text-xs">/v1</code> via the edge URL.
          </p>
          {cloudSyncing && (
            <div className="flex items-center gap-3 p-3 bg-primary/10 border border-primary/30 rounded-lg">
              <span className="material-symbols-outlined animate-spin text-primary">progress_activity</span>
              <p className="text-sm font-medium text-primary">
                {syncStep === "syncing" && "Syncing data to D1..."}
                {syncStep === "verifying" && "Verifying connection..."}
              </p>
            </div>
          )}
          <div className="flex gap-2">
            <Button onClick={handleEnableCloud} fullWidth disabled={cloudSyncing}>
              {cloudSyncing ? "Working..." : "Enable"}
            </Button>
            <Button onClick={() => setShowEnableModal(false)} variant="ghost" fullWidth disabled={cloudSyncing}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={showDisableModal} title="Disable Cloud Worker" onClose={() => setShowDisableModal(false)}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">
            Syncs latest tokens from D1, then removes this machine’s cache on the Worker.
          </p>
          <div className="flex gap-2">
            <Button onClick={handleConfirmDisable} fullWidth disabled={cloudSyncing} className="bg-red-500!">
              {cloudSyncing ? "Working..." : "Disable"}
            </Button>
            <Button onClick={() => setShowDisableModal(false)} variant="ghost" fullWidth disabled={cloudSyncing}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

CloudWorkerSection.propTypes = {
  onKeysChanged: PropTypes.func,
};
