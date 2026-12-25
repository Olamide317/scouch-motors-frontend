import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, CreditCard, RefreshCw } from "lucide-react";

import {
  getAdminTestPaymentDetails,
  getAdminTestPayments,
  reconcileAdminTestPayment,
} from "../../services/paymentService";

const PER_PAGE = 15;

function statusLabel(value) {
  if (!value) return "Unknown";
  if (value === "sandbox_matched") return "Sandbox Matched (Demo)";
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatNaira(amountNGN) {
  if (!Number.isFinite(amountNGN)) return "Unavailable";
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(amountNGN);
}

function isPaymentSettledReadOnly(payment) {
  if (!payment || typeof payment !== "object") {
    return false;
  }

  return (
    payment.status === "success" &&
    payment.settlementStatus === "confirmed" &&
    payment.reconciliationStatus !== "required" &&
    payment.booking?.reconciliationStatus !== "required"
  );
}

export function PaymentInspectionPanel({
  inspectedPayment,
  inspectedLock,
  action,
  setAction,
  reason,
  setReason,
  submitting,
  reconcileFeedback,
  onSubmit,
}) {
  const isSettledReadOnly = isPaymentSettledReadOnly(inspectedPayment);

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-[#F87927]">
          Payment Inspection (Test Mode)
        </p>
        <h2 className="mt-1 break-all text-lg font-bold text-[#233D4D]">
          {inspectedPayment.reference}
        </h2>
        <p className="mt-1 text-2xl font-bold text-[#233D4D]">
          {formatNaira(inspectedPayment.amountNGN)}
        </p>
      </div>

      <div className="grid gap-3 rounded-xl bg-[#F7F8FA] p-4 text-xs text-[#233D4D] sm:grid-cols-2">
        <p>
          <strong>Customer:</strong>{" "}
          {inspectedPayment.customer
            ? `${inspectedPayment.customer.firstName ?? ""} ${inspectedPayment.customer.lastName ?? ""}`.trim() ||
              "Unavailable"
            : "Unavailable"}
        </p>
        <p>
          <strong>Vehicle:</strong>{" "}
          {inspectedPayment.vehicle
            ? `${inspectedPayment.vehicle.year ?? ""} ${inspectedPayment.vehicle.brand ?? ""} ${inspectedPayment.vehicle.model ?? ""}`.trim() ||
              "Unavailable"
            : "Unavailable"}
        </p>
        {inspectedPayment.booking?.rentalPeriod && (
          <p className="sm:col-span-2">
            <strong>Rental period:</strong>{" "}
            {formatDate(inspectedPayment.booking.rentalPeriod.pickupAt)} →{" "}
            {formatDate(inspectedPayment.booking.rentalPeriod.returnAt)}
          </p>
        )}
        <p>
          <strong>Payment status:</strong>{" "}
          {statusLabel(inspectedPayment.status)}
        </p>
        <p>
          <strong>Settlement:</strong>{" "}
          {statusLabel(inspectedPayment.settlementStatus)}
        </p>
        <p>
          <strong>Reconciliation:</strong>{" "}
          {statusLabel(inspectedPayment.reconciliationStatus)}
        </p>
        <p>
          <strong>Booking status:</strong>{" "}
          {statusLabel(inspectedPayment.booking?.status)}
        </p>
        <p>
          <strong>Verification:</strong>{" "}
          {statusLabel(inspectedPayment.booking?.verificationStatus)}
        </p>
        <p>
          <strong>Booking payment:</strong>{" "}
          {statusLabel(inspectedPayment.booking?.paymentStatus)}
        </p>
        {inspectedLock && (
          <p className="sm:col-span-2">
            <strong>Checkout lock:</strong> {statusLabel(inspectedLock.status)}{" "}
            (expires {formatDate(inspectedLock.expiresAt)})
          </p>
        )}
      </div>

      {inspectedPayment.reconciliationReason && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900">
          <p className="font-semibold">Recorded Conflict Reason</p>
          <p className="mt-1">
            {inspectedPayment.reconciliationReason.replaceAll("_", " ")}
          </p>
          {inspectedPayment.reconciliationContext && (
            <p className="mt-2 text-[11px] text-amber-900/80">
              Context at conflict: Booking{" "}
              {statusLabel(
                inspectedPayment.reconciliationContext.bookingStatus,
              )}{" "}
              · Lock{" "}
              {statusLabel(inspectedPayment.reconciliationContext.lockStatus)}
            </p>
          )}
        </div>
      )}

      {/* READ-ONLY SETTLED STATE OR RECONCILIATION FORM */}
      {isSettledReadOnly ? (
        <div
          role="status"
          className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-5 text-emerald-900"
        >
          <p className="text-sm font-bold text-emerald-950">
            Payment Settled &amp; Confirmed (Read-Only)
          </p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            <p>
              <strong>Payment Status:</strong>{" "}
              {statusLabel(inspectedPayment.status)}
            </p>
            <p>
              <strong>Settlement Status:</strong>{" "}
              {statusLabel(inspectedPayment.settlementStatus)}
            </p>
            <p>
              <strong>Booking Payment Status:</strong>{" "}
              {statusLabel(inspectedPayment.booking?.paymentStatus)}
            </p>
            <p>
              <strong>Reconciliation Status:</strong>{" "}
              {statusLabel(inspectedPayment.reconciliationStatus)}
            </p>
            {inspectedPayment.settledAt && (
              <p className="sm:col-span-2">
                <strong>Settled At:</strong>{" "}
                {formatDate(inspectedPayment.settledAt)}
              </p>
            )}
          </div>
          <p>
            This Paystack test-mode transaction has already been verified and
            settled against its booking. No further reconciliation action is
            available for an already-settled payment.
          </p>
        </div>
      ) : (
        <form
          onSubmit={onSubmit}
          className="space-y-4 border-t border-[#EAECF0] pt-4"
        >
          <h3 className="text-sm font-bold text-[#233D4D]">
            Execute Reconciliation Action
          </h3>

          <div>
            <label
              htmlFor="reconcile-action"
              className="block text-xs font-semibold text-[#233D4D]"
            >
              Action
            </label>
            <select
              id="reconcile-action"
              value={action}
              disabled={submitting}
              onChange={(event) => setAction(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[#CBD5DF] bg-white px-3 text-sm text-[#233D4D]"
            >
              <option value="preserve_unresolved">
                Preserve Unresolved (keep flagged for review)
              </option>
              <option value="confirm_reservation">
                Confirm Reservation (if server checks pass)
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="reconcile-reason"
              className="block text-xs font-semibold text-[#233D4D]"
            >
              Explanatory reason (required, 1–500 characters)
            </label>
            <textarea
              id="reconcile-reason"
              rows={3}
              maxLength={500}
              required
              value={reason}
              disabled={submitting}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Document why you are confirming or preserving this test payment..."
              className="mt-1 w-full rounded-xl border border-[#CBD5DF] px-3 py-2 text-sm text-[#233D4D] outline-none focus:border-[#F87927]"
            />
          </div>

          {reconcileFeedback.text && (
            <p
              role={reconcileFeedback.type === "error" ? "alert" : "status"}
              className={`rounded-xl p-3 text-xs leading-5 ${
                reconcileFeedback.type === "error"
                  ? "bg-red-50 text-red-700"
                  : "bg-green-50 text-green-800"
              }`}
            >
              {reconcileFeedback.text}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !reason.trim()}
            className="min-h-11 w-full rounded-xl bg-[#233D4D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#34596F] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting
              ? "Submitting Reconciliation..."
              : "Submit Reconciliation"}
          </button>
        </form>
      )}

      {/* AUDIT HISTORY */}
      <div className="border-t border-[#EAECF0] pt-4">
        <h3 className="text-sm font-bold text-[#233D4D]">
          Reconciliation Audit History (
          {inspectedPayment.reconciliationAudit?.length ?? 0})
        </h3>

        {!inspectedPayment.reconciliationAudit?.length ? (
          <p className="mt-2 text-xs text-[#3D3D3D]/65">
            No reconciliation audit entries recorded yet.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {inspectedPayment.reconciliationAudit.map((entry, idx) => (
              <li
                key={`${entry.recordedAt || idx}-${idx}`}
                className="rounded-xl border border-[#EAECF0] bg-[#FAFAFA] p-3 text-xs text-[#233D4D]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {statusLabel(entry.action)} → {statusLabel(entry.outcome)}
                  </span>
                  <span className="text-[#3D3D3D]/60">
                    {formatDate(entry.recordedAt)}
                  </span>
                </div>
                {entry.reason && (
                  <p className="mt-1 text-[#3D3D3D]/80">
                    Reason: {entry.reason}
                  </p>
                )}
                {entry.conflictReason && (
                  <p className="mt-1 text-amber-900">
                    Conflict: {entry.conflictReason.replaceAll("_", " ")}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function AdminPaymentReconciliation() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialRef = searchParams.get("reference") || "";

  const [reconciliationFilter, setReconciliationFilter] = useState("required");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [listRefreshId, setListRefreshId] = useState(0);

  const [listSnapshot, setListSnapshot] = useState({
    key: null,
    payments: [],
    pagination: { page: 1, total: 0, totalPages: 0 },
    error: "",
  });

  const [selectedReference, setSelectedReference] = useState(initialRef);
  const [detailRefreshId, setDetailRefreshId] = useState(0);
  const [detailSnapshot, setDetailSnapshot] = useState({
    key: null,
    details: null,
    error: "",
  });

  const [action, setAction] = useState("preserve_unresolved");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reconcileFeedback, setReconcileFeedback] = useState({
    type: "",
    text: "",
  });

  const listKey = `${page}|${reconciliationFilter}|${statusFilter}|${listRefreshId}`;
  const loading = listSnapshot.key !== listKey;
  const payments = listSnapshot.payments;
  const pagination = listSnapshot.pagination;
  const listError = listSnapshot.key === listKey ? listSnapshot.error : "";

  const detailKey = selectedReference
    ? `${selectedReference}|${detailRefreshId}`
    : null;
  const detailsLoading = Boolean(
    detailKey && detailSnapshot.key !== detailKey,
  );
  const details =
    detailKey && detailSnapshot.key === detailKey
      ? detailSnapshot.details
      : null;
  const detailsError =
    detailKey && detailSnapshot.key === detailKey ? detailSnapshot.error : "";

  useEffect(() => {
    let active = true;

    async function fetchPayments() {
      try {
        const result = await getAdminTestPayments({
          page,
          limit: PER_PAGE,
          reconciliationStatus: reconciliationFilter,
          status: statusFilter,
        });

        if (!active) return;

        if (result?.success !== true || !Array.isArray(result.payments)) {
          throw new Error("Unexpected admin test payments response.");
        }

        setListSnapshot({
          key: listKey,
          payments: result.payments,
          pagination: {
            page: Number(result.pagination?.page) || page,
            total: Number(result.pagination?.total) || result.payments.length,
            totalPages: Number(result.pagination?.totalPages) || 1,
          },
          error: "",
        });
      } catch (err) {
        if (!active) return;
        setListSnapshot({
          key: listKey,
          payments: [],
          pagination: { page: 1, total: 0, totalPages: 0 },
          error: err.message || "Unable to load Paystack test payments.",
        });
      }
    }

    fetchPayments();

    return () => {
      active = false;
    };
  }, [page, reconciliationFilter, statusFilter, listKey]);

  useEffect(() => {
    if (!detailKey || !selectedReference) return;

    let active = true;

    async function fetchDetails() {
      try {
        const result = await getAdminTestPaymentDetails(selectedReference);
        if (!active) return;

        if (result?.success !== true || !result.payment) {
          throw new Error("Unexpected payment detail response.");
        }

        setDetailSnapshot({
          key: detailKey,
          details: {
            payment: result.payment,
            lock: result.lock ?? null,
          },
          error: "",
        });
      } catch (err) {
        if (!active) return;
        setDetailSnapshot({
          key: detailKey,
          details: null,
          error: err.message || "Unable to load payment details.",
        });
      }
    }

    fetchDetails();

    return () => {
      active = false;
    };
  }, [detailKey, selectedReference]);

  function selectPayment(reference) {
    setSelectedReference(reference);
    setReconcileFeedback({ type: "", text: "" });
    setReason("");
    const next = new URLSearchParams(searchParams);
    next.set("reference", reference);
    setSearchParams(next, { replace: true });
  }

  async function handleReconcile(event) {
    event.preventDefault();
    if (
      !selectedReference ||
      submitting ||
      isPaymentSettledReadOnly(details?.payment)
    ) {
      return;
    }

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 1 || trimmedReason.length > 500) {
      setReconcileFeedback({
        type: "error",
        text: "An explanatory reason (1 to 500 characters) is required.",
      });
      return;
    }

    if (
      action === "confirm_reservation" &&
      !window.confirm(
        "Confirm this test-mode reservation if backend availability and lock checks pass? Payment amounts and verification statuses are never overridden."
      )
    ) {
      return;
    }

    setSubmitting(true);
    setReconcileFeedback({ type: "", text: "" });

    try {
      const result = await reconcileAdminTestPayment(selectedReference, {
        action,
        reason: trimmedReason,
      });

      setReconcileFeedback({
        type: "success",
        text: `Reconciliation completed: ${statusLabel(result?.outcome)}.`,
      });
      setReason("");
      setListRefreshId((id) => id + 1);
      setDetailRefreshId((id) => id + 1);
    } catch (err) {
      setReconcileFeedback({
        type: "error",
        text: err.message || "Unable to reconcile test payment.",
      });

      // Refresh details even on 409 conflictBlockedConfirmation so updated
      // reconciliationReason and auditEntry appear immediately.
      setListRefreshId((id) => id + 1);
      setDetailRefreshId((id) => id + 1);
    } finally {
      setSubmitting(false);
    }
  }

  const inspectedPayment = details?.payment;
  const inspectedLock = details?.lock;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-bold text-[#233D4D]">
              Paystack Test Payment Reconciliation
            </h1>
            <span className="rounded-full bg-[#C2E8FF] px-3 py-1 text-xs font-semibold text-[#233D4D]">
              Test Mode Only
            </span>
          </div>
          <p className="mt-2 text-sm text-[#3D3D3D]/70">
            Inspect unresolved Paystack test transactions, review conflict
            reasons and audit logs, and execute backend-enforced reconciliation
            actions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setListRefreshId((id) => id + 1);
            if (selectedReference) {
              setDetailRefreshId((id) => id + 1);
            }
          }}
          disabled={loading || detailsLoading || submitting}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#EAECF0] bg-white px-4 py-2 text-sm font-semibold text-[#233D4D] hover:bg-[#EAECF0] disabled:opacity-50"
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      <div className="rounded-2xl border border-[#C2E8FF] bg-[#C2E8FF]/30 p-4 text-sm leading-6 text-[#233D4D]">
        <strong>Test mode safeguard:</strong> All records here are Paystack Test
        Mode transactions. Reconciliation actions are validated strictly by the
        backend — amounts, verification status, and reservation availability
        cannot be overridden from the frontend.
      </div>

      {/* FILTERS */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-[#EAECF0] bg-white p-5">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label
              htmlFor="reconcile-status-filter"
              className="block text-sm font-semibold text-[#233D4D]"
            >
              Reconciliation status
            </label>
            <select
              id="reconcile-status-filter"
              value={reconciliationFilter}
              onChange={(event) => {
                setReconciliationFilter(event.target.value);
                setPage(1);
              }}
              className="mt-2 min-h-11 rounded-lg border border-[#CBD5DF] bg-white px-3 text-sm text-[#233D4D]"
            >
              <option value="required">Reconciliation Required</option>
              <option value="all">All Test Payments</option>
              <option value="none">None</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="payment-status-filter"
              className="block text-sm font-semibold text-[#233D4D]"
            >
              Payment status
            </label>
            <select
              id="payment-status-filter"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
              }}
              className="mt-2 min-h-11 rounded-lg border border-[#CBD5DF] bg-white px-3 text-sm text-[#233D4D]"
            >
              <option value="all">All payment statuses</option>
              <option value="created">Created</option>
              <option value="initialized">Initialized</option>
              <option value="pending">Pending</option>
              <option value="success">Success</option>
              <option value="failed">Failed</option>
              <option value="abandoned">Abandoned</option>
            </select>
          </div>
        </div>

        <p className="text-sm text-[#3D3D3D]/70" aria-live="polite">
          {loading
            ? "Loading..."
            : `${pagination.total} ${pagination.total === 1 ? "payment" : "payments"}`}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
        {/* PAYMENT LIST */}
        <div className="space-y-4">
          {loading ? (
            <div role="status" className="rounded-2xl bg-white p-6 text-sm text-[#233D4D]">
              Loading Paystack test payments...
            </div>
          ) : listError ? (
            <div role="alert" className="rounded-2xl bg-red-50 p-6 text-sm text-red-700">
              {listError}
            </div>
          ) : payments.length === 0 ? (
            <div className="rounded-2xl border border-[#EAECF0] bg-white p-8 text-center text-sm text-[#3D3D3D]/70">
              No test payments match these filters.
            </div>
          ) : (
            payments.map((payment) => {
              const isSelected = selectedReference === payment.reference;
              const vehicleTitle = payment.vehicle
                ? `${payment.vehicle.year ?? ""} ${payment.vehicle.brand ?? ""} ${payment.vehicle.model ?? ""}`.trim()
                : "Vehicle unavailable";
              const customerName = payment.customer
                ? `${payment.customer.firstName ?? ""} ${payment.customer.lastName ?? ""}`.trim()
                : "Customer unavailable";

              return (
                <article
                  key={payment.reference}
                  className={`rounded-2xl border bg-white p-5 transition-colors ${
                    isSelected
                      ? "border-[#F87927] ring-2 ring-[#F87927]/15"
                      : "border-[#EAECF0]"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-base font-bold text-[#233D4D]">
                        {formatNaira(payment.amountNGN)}
                      </p>
                      <p className="mt-1 break-all text-xs text-[#3D3D3D]/70">
                        Ref: {payment.reference}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {payment.reconciliationStatus === "required" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
                          <AlertTriangle size={12} />
                          Required
                        </span>
                      )}
                      <span className="rounded-full bg-[#EAECF0] px-3 py-1 text-xs font-semibold text-[#233D4D]">
                        {statusLabel(payment.status)} ·{" "}
                        {statusLabel(payment.settlementStatus)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-2 text-xs text-[#3D3D3D]/80 sm:grid-cols-2">
                    <p>
                      <strong>Customer:</strong> {customerName}
                    </p>
                    <p>
                      <strong>Vehicle:</strong> {vehicleTitle}
                    </p>
                    <p>
                      <strong>Recorded:</strong>{" "}
                      {formatDate(
                        payment.reconciliationRecordedAt || payment.createdAt,
                      )}
                    </p>
                    <p>
                      <strong>Booking:</strong>{" "}
                      {statusLabel(payment.booking?.status)}
                    </p>
                  </div>

                  {payment.reconciliationReason && (
                    <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
                      <strong>Conflict reason:</strong>{" "}
                      {payment.reconciliationReason.replaceAll("_", " ")}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => selectPayment(payment.reference)}
                    className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#233D4D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#34596F]"
                  >
                    <CreditCard size={14} />
                    {isSelected
                      ? "Inspecting"
                      : isPaymentSettledReadOnly(payment)
                        ? "Inspect Details"
                        : "Inspect & Reconcile"}
                  </button>
                </article>
              );
            })
          )}

          {!loading && !listError && pagination.totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EAECF0] bg-white p-4">
              <p className="text-sm text-[#233D4D]">
                Page {pagination.page} of {pagination.totalPages}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-[#EAECF0] px-4 py-2 text-sm font-semibold text-[#233D4D] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-[#EAECF0] px-4 py-2 text-sm font-semibold text-[#233D4D] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>

        {/* INSPECTION & RECONCILIATION PANEL */}
        <aside className="rounded-2xl border border-[#EAECF0] bg-white p-5 sm:p-6 lg:sticky lg:top-6">
          {!selectedReference ? (
            <p className="text-sm text-[#3D3D3D]/70">
              Select a Paystack test payment from the list to inspect its
              booking, checkout lock, conflict reason, and reconciliation audit
              history.
            </p>
          ) : detailsLoading ? (
            <p role="status" className="text-sm text-[#233D4D]">
              Loading payment details...
            </p>
          ) : detailsError ? (
            <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
              {detailsError}
            </p>
          ) : inspectedPayment ? (
            <PaymentInspectionPanel
              inspectedPayment={inspectedPayment}
              inspectedLock={inspectedLock}
              action={action}
              setAction={setAction}
              reason={reason}
              setReason={setReason}
              submitting={submitting}
              reconcileFeedback={reconcileFeedback}
              onSubmit={handleReconcile}
            />
          ) : null}
        </aside>
      </div>
    </section>
  );
}

export default AdminPaymentReconciliation;
