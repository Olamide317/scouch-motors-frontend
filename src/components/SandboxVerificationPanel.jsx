import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";

import {
  getMyVerificationStatus,
  runSandboxVerification,
  startSandboxVerification,
} from "../services/verificationService";

const STATUS_META = {
  not_started: {
    label: "Not Started",
    tone: "bg-[#EAECF0] text-[#233D4D]",
    summary:
      "You have not started a sandbox verification session yet.",
  },
  created: {
    label: "Session Created (Ready to Run)",
    tone: "bg-blue-50 text-blue-800",
    summary:
      "Your sandbox verification session is ready. Run the Ninja sandbox check to evaluate the synthetic demo identity.",
  },
  pending: {
    label: "Pending",
    tone: "bg-amber-50 text-amber-800",
    summary:
      "A verification session is pending. Refresh to check the latest status.",
  },
  processing: {
    label: "Processing",
    tone: "bg-amber-50 text-amber-800",
    summary:
      "A verification attempt is currently processing. Wait a moment and refresh.",
  },
  reconciling: {
    label: "Reconciling",
    tone: "bg-amber-50 text-amber-800",
    summary:
      "Verification status is currently reconciling.",
  },
  sandbox_matched: {
    label: "Sandbox Matched (Demo Only)",
    tone: "bg-emerald-50 text-emerald-800",
    summary:
      "Synthetic Ninja sandbox verification matched. This satisfies sandbox/demo checkout rules only and is distinct from genuine identity approval.",
  },
  succeeded: {
    label: "Verified",
    tone: "bg-emerald-50 text-emerald-800",
    summary: "Identity verification completed.",
  },
  sandbox_mismatch: {
    label: "Sandbox Name Mismatch",
    tone: "bg-amber-50 text-amber-900",
    summary:
      "The sandbox check returned a name mismatch. You may start a new sandbox attempt if remaining cycle attempts allow.",
  },
  name_mismatch: {
    label: "Name Mismatch",
    tone: "bg-amber-50 text-amber-900",
    summary:
      "The check returned a name mismatch. You may start a new attempt if remaining cycle attempts allow.",
  },
  sandbox_error: {
    label: "Sandbox Technical Error",
    tone: "bg-red-50 text-red-700",
    summary:
      "The Ninja sandbox check encountered a technical error. You may start a new sandbox session if your attempt allowance permits.",
  },
  technical_failure: {
    label: "Technical Failure",
    tone: "bg-red-50 text-red-700",
    summary:
      "A technical failure occurred during verification. You may try starting a new session.",
  },
  sandbox_not_found: {
    label: "Sandbox Record Not Found (Review Required)",
    tone: "bg-red-50 text-red-700",
    summary:
      "No matching synthetic record was found. This session requires review before another attempt can be started.",
  },
  sandbox_review: {
    label: "Sandbox Review Required",
    tone: "bg-amber-50 text-amber-900",
    summary:
      "This verification session requires manual review before another attempt can be started.",
  },
  recovery_exhausted: {
    label: "Attempts Exhausted",
    tone: "bg-red-50 text-red-700",
    summary:
      "Verification retry or recovery attempts have been exhausted for this cycle.",
  },
  cancelled: {
    label: "Cancelled",
    tone: "bg-[#EAECF0] text-[#233D4D]",
    summary:
      "The previous session was cancelled. You can start a new sandbox session.",
  },
  expired: {
    label: "Expired",
    tone: "bg-[#EAECF0] text-[#233D4D]",
    summary:
      "The previous session expired. You can start a new sandbox session.",
  },
  incorrect_credentials: {
    label: "Unsuccessful Check",
    tone: "bg-amber-50 text-amber-900",
    summary:
      "The previous check was unsuccessful. You may retry within your remaining attempt limit.",
  },
};

const RETRYABLE_STATUSES = new Set([
  "not_started",
  "sandbox_error",
  "technical_failure",
  "sandbox_mismatch",
  "name_mismatch",
  "incorrect_credentials",
  "cancelled",
  "expired",
]);

function formatDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function SandboxVerificationPanel({
  verificationNotRequired = false,
  onVerificationUpdated,
}) {
  const [reloadId, setReloadId] = useState(0);
  const [snapshot, setSnapshot] = useState({
    reloadId: -1,
    verification: null,
    error: "",
  });
  const [lastRunDetails, setLastRunDetails] = useState(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const [sandboxDisabled, setSandboxDisabled] = useState(false);

  const loading = snapshot.reloadId !== reloadId;
  const verification = snapshot.verification;
  const error = actionError || snapshot.error;

  useEffect(() => {
    let active = true;

    async function fetchStatus() {
      try {
        const result = await getMyVerificationStatus();
        if (!active) return;
        setSnapshot({
          reloadId,
          verification: result?.verification ?? null,
          error: "",
        });
      } catch (err) {
        if (!active) return;
        setSnapshot({
          reloadId,
          verification: null,
          error: err.message || "Unable to load verification status.",
        });
      }
    }

    fetchStatus();

    return () => {
      active = false;
    };
  }, [reloadId]);

  const refreshStatus = useCallback(async () => {
    setActionError("");
    try {
      const result = await getMyVerificationStatus();
      setSnapshot((prev) => ({
        ...prev,
        verification: result?.verification ?? null,
        error: "",
      }));
    } catch (err) {
      setActionError(err.message || "Unable to load verification status.");
    }
  }, []);

  async function handleStartSession() {
    if (busy || !consentChecked) return;
    setBusy("start");
    setActionError("");
    setLastRunDetails(null);

    try {
      const result = await startSandboxVerification();
      setSnapshot((prev) => ({
        ...prev,
        verification: result?.verification ?? null,
        error: "",
      }));
      if (onVerificationUpdated) {
        onVerificationUpdated();
      }
    } catch (err) {
      if (err?.status === 403) {
        setSandboxDisabled(true);
      }
      await refreshStatus();
      setActionError(err.message || "Unable to start sandbox verification.");
    } finally {
      setBusy("");
    }
  }

  async function handleRunSandbox() {
    if (busy) return;
    setBusy("run");
    setActionError("");

    try {
      const result = await runSandboxVerification();
      setLastRunDetails(result?.verification ?? null);
      await refreshStatus();
      if (onVerificationUpdated) {
        onVerificationUpdated();
      }
    } catch (err) {
      if (err?.status === 403) {
        setSandboxDisabled(true);
      }
      await refreshStatus();
      setActionError(err.message || "Unable to run sandbox verification.");
    } finally {
      setBusy("");
    }
  }

  const status = verification?.status || "not_started";
  const meta = STATUS_META[status] || {
    label: status.replaceAll("_", " "),
    tone: "bg-[#EAECF0] text-[#233D4D]",
    summary: "Verification status loaded from the server.",
  };

  const canStart = !sandboxDisabled && RETRYABLE_STATUSES.has(status);
  const canRun = !sandboxDisabled && status === "created";
  const isMatched = status === "sandbox_matched" || status === "succeeded";

  return (
    <section
      aria-labelledby="sandbox-verification-heading"
      className="mt-8 rounded-2xl border border-[#EAECF0] bg-[#F7F8FA] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#233D4D] text-white">
            {isMatched ? <ShieldCheck size={20} /> : <ShieldAlert size={20} />}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="sandbox-verification-heading"
                className="text-lg font-bold text-[#233D4D]"
              >
                Identity Verification (Sandbox Demo)
              </h2>
              <span className="rounded-full bg-[#C2E8FF] px-3 py-0.5 text-xs font-semibold text-[#233D4D]">
                Sandbox / Demo Only
              </span>
            </div>
            <p className="mt-1 text-sm text-[#3D3D3D]/75">
              {verificationNotRequired
                ? "Identity verification is currently marked not required by policy, or you can inspect your sandbox session status below."
                : "Approved bookings require valid sandbox verification (or genuine approval) before Paystack test checkout can be initialized."}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setActionError("");
            setReloadId((id) => id + 1);
          }}
          disabled={loading || Boolean(busy)}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#EAECF0] bg-white px-4 py-2 text-xs font-semibold text-[#233D4D] hover:bg-[#EAECF0] disabled:opacity-50"
        >
          <RefreshCw size={15} />
          Refresh Status
        </button>
      </div>

      {/* CLEAR SANDBOX NOTICE */}
      <div className="mt-4 rounded-xl border border-[#C2E8FF] bg-white p-4 text-xs leading-6 text-[#233D4D]">
        <strong>Demo mode notice:</strong> This uses Ninja&apos;s synthetic
        sandbox environment. Do <strong>not</strong> enter or upload real NIN
        numbers or genuine identity documents. A{" "}
        <code>sandbox_matched</code> result is for testing only and does not
        constitute genuine identity approval (<code>approved</code>).
      </div>

      {loading ? (
        <p role="status" className="mt-4 text-sm text-[#233D4D]">
          Loading verification status...
        </p>
      ) : (
        <div className="mt-4 rounded-xl border border-[#EAECF0] bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#3D3D3D]/60">
                Current Status
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${meta.tone}`}
                >
                  {meta.label}
                </span>
                {verification?.resultType === "sandbox_demo" && (
                  <span className="text-xs font-medium text-[#3D3D3D]/60">
                    Environment: sandbox_demo
                  </span>
                )}
              </div>
            </div>

            {verification?.session?.id && (
              <p className="text-xs text-[#3D3D3D]/60 break-all">
                Session: {verification.session.id}
              </p>
            )}
          </div>

          <p className="mt-3 text-sm leading-6 text-[#3D3D3D]/80">
            {meta.summary}
          </p>

          {lastRunDetails?.reason && (
            <p className="mt-2 text-xs text-[#3D3D3D]/70">
              <strong>Latest sandbox outcome reason:</strong>{" "}
              {lastRunDetails.reason.replaceAll("_", " ")}
            </p>
          )}

          {verification?.session && (
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-[#3D3D3D]/65">
              <span>Method: {String(verification.session.method || "nin").toUpperCase()}</span>
              <span>Provider: {verification.session.provider || "ninja"}</span>
              {formatDate(verification.session.createdAt) && (
                <span>Started: {formatDate(verification.session.createdAt)}</span>
              )}
              {formatDate(verification.session.completedAt) && (
                <span>Completed: {formatDate(verification.session.completedAt)}</span>
              )}
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </p>
          )}

          {canStart && (
            <div className="mt-4 border-t border-[#EAECF0] pt-4">
              <label className="flex items-start gap-3 text-sm text-[#233D4D]">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(event) => setConsentChecked(event.target.checked)}
                  disabled={Boolean(busy)}
                  className="mt-1 h-4 w-4 rounded border-[#CBD5DF] accent-[#F87927]"
                />
                <span>
                  I consent to run a synthetic Ninja{" "}
                  <strong>sandbox demo</strong> verification check (no real
                  identity information will be submitted).
                </span>
              </label>

              <button
                type="button"
                onClick={handleStartSession}
                disabled={!consentChecked || Boolean(busy)}
                className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#233D4D] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#34596F] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy === "start"
                  ? "Starting Sandbox Session..."
                  : status === "not_started"
                    ? "Start Sandbox Verification"
                    : "Start New Sandbox Attempt"}
              </button>
            </div>
          )}

          {canRun && (
            <div className="mt-4 border-t border-[#EAECF0] pt-4">
              <button
                type="button"
                onClick={handleRunSandbox}
                disabled={Boolean(busy)}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#F87927] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#E96D1B] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy === "run"
                  ? "Running Ninja Sandbox Check..."
                  : "Run Sandbox Check"}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default SandboxVerificationPanel;
