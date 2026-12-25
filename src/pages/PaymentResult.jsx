import { useEffect, useState, useSyncExternalStore } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";

import { getAccessToken, subscribeToAuthChanges } from "../services/api";
import { verifyTestPayment } from "../services/paymentService";

function formatNairaFromKobo(amountKobo) {
  if (!Number.isFinite(amountKobo)) return "Unavailable";
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
  }).format(amountKobo / 100);
}

function statusLabel(value) {
  if (!value) return "Unknown";
  if (value === "sandbox_matched") return "Sandbox Matched (Demo)";
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function PaymentResult() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const token = useSyncExternalStore(subscribeToAuthChanges, getAccessToken);
  const reference = searchParams.get("reference") || searchParams.get("trxref");
  const validReference =
    Boolean(reference) && /^[A-Za-z0-9.=-]{1,100}$/.test(reference);

  const [retryCount, setRetryCount] = useState(0);
  const [snapshot, setSnapshot] = useState({
    key: null,
    result: null,
    error: "",
    requiresSignIn: false,
  });

  const requestKey =
    validReference && token ? `${reference}|${token}|${retryCount}` : null;

  useEffect(() => {
    if (!requestKey) return;

    let active = true;

    async function verify() {
      try {
        const response = await verifyTestPayment(reference);
        if (!active) return;
        setSnapshot({
          key: requestKey,
          result: response,
          error: "",
          requiresSignIn: false,
        });
      } catch (err) {
        if (!active) return;
        setSnapshot({
          key: requestKey,
          result: null,
          error: err.message || "Verification failed.",
          requiresSignIn: err?.status === 401 || !getAccessToken(),
        });
      }
    }

    verify();

    return () => {
      active = false;
    };
  }, [reference, requestKey]);

  const loading = Boolean(requestKey && snapshot.key !== requestKey);
  const currentSnapshot =
    requestKey && snapshot.key === requestKey ? snapshot : null;

  const result = currentSnapshot?.result ?? null;
  const requiresSignIn = !token
    ? true
    : Boolean(currentSnapshot?.requiresSignIn);
  const error = !validReference
    ? "Missing or invalid payment reference."
    : !token
      ? "Please sign in to verify your Paystack test transaction."
      : currentSnapshot?.error || "";

  const payment = result?.payment;
  const booking = result?.booking;
  const outcome = result?.outcome;
  const reconciliationRequired = Boolean(result?.reconciliationRequired);

  const headingText = (() => {
    if (!result) return "";
    if (outcome === "confirmed" || result.bookingConfirmed) {
      return "Test Transaction Verified & Booking Confirmed (Test Mode)";
    }
    if (reconciliationRequired || outcome === "reconciliation_required") {
      return "Payment Verified — Reconciliation Required";
    }
    if (outcome === "pending") {
      return "Transaction Still Pending";
    }
    if (outcome === "failed" || outcome === "abandoned") {
      return `Transaction ${statusLabel(outcome)}`;
    }
    return `Transaction status: ${statusLabel(payment?.status)}`;
  })();

  return (
    <main className="min-h-[65vh] bg-white px-5 py-16">
      <section className="mx-auto max-w-[660px] rounded-2xl border border-[#EAECF0] p-8 text-center shadow-sm">
        <span className="inline-block rounded-full bg-[#C2E8FF]/60 px-3 py-1 text-xs font-semibold text-[#233D4D]">
          Paystack Test Mode
        </span>

        <h1 className="mt-3 text-3xl font-bold text-[#233D4D]">
          Paystack Test Payment
        </h1>

        {loading && (
          <p role="status" className="mt-6 text-[#233D4D]">
            Verifying transaction with Paystack...
          </p>
        )}

        {error && (
          <div role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">
            <p>{error}</p>
            {requiresSignIn && (
              <Link
                to="/login"
                state={{ from: `${location.pathname}${location.search}` }}
                className="mt-3 inline-flex rounded-xl bg-[#233D4D] px-5 py-2.5 text-sm font-semibold text-white"
              >
                Sign In to Verify Payment
              </Link>
            )}
          </div>
        )}

        {payment && (
          <div className="mt-6 space-y-5 text-left">
            <p className="text-center text-xl font-semibold text-[#233D4D]">
              {headingText}
            </p>

            <div className="rounded-xl bg-[#F7F8FA] p-4 text-sm space-y-2">
              <p className="break-all text-[#3D3D3D]">
                <strong>Reference:</strong> {payment.reference}
              </p>
              <p className="text-[#233D4D]">
                <strong>Amount:</strong>{" "}
                {formatNairaFromKobo(payment.amountKobo)}
              </p>
              <p className="text-[#3D3D3D]">
                <strong>Payment Status:</strong> {statusLabel(payment.status)}
              </p>
              <p className="text-[#3D3D3D]">
                <strong>Settlement Status:</strong>{" "}
                {statusLabel(payment.settlementStatus)}
              </p>
            </div>

            {booking && (
              <div className="rounded-xl border border-[#EAECF0] p-4 text-sm space-y-2">
                <p className="font-semibold text-[#233D4D]">
                  Associated Booking Status
                </p>
                <p className="text-[#3D3D3D]">
                  <strong>Booking Status:</strong>{" "}
                  {statusLabel(booking.status)}
                </p>
                <p className="text-[#3D3D3D]">
                  <strong>Booking Payment Status:</strong>{" "}
                  {statusLabel(booking.paymentStatus)}
                </p>
                <p className="text-[#3D3D3D]">
                  <strong>Verification Status:</strong>{" "}
                  {statusLabel(booking.verificationStatus)}
                </p>
              </div>
            )}

            {reconciliationRequired && (
              <div
                role="alert"
                className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
              >
                <p className="font-semibold">Administrator Review Needed</p>
                <p className="mt-1">
                  This test payment could not automatically confirm the booking
                  {result.reconciliationReason
                    ? ` (${result.reconciliationReason.replaceAll("_", " ")})`
                    : ""}
                  . An administrator can inspect and reconcile it from the
                  reconciliation dashboard.
                </p>
              </div>
            )}

            <p className="rounded-xl bg-[#EAECF0] p-4 text-xs leading-6 text-[#233D4D]">
              This transaction was processed in Paystack Test Mode. No real
              money was charged.
            </p>
          </div>
        )}

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {outcome === "pending" && !loading && (
            <button
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
              className="inline-flex rounded-xl bg-[#F87927] px-6 py-3 font-semibold text-white hover:bg-[#E96D1B]"
            >
              Re-check Transaction Status
            </button>
          )}

          <Link
            to="/my-bookings"
            className="inline-flex rounded-xl bg-[#233D4D] px-6 py-3 font-semibold text-white hover:bg-[#34596F]"
          >
            Back to My Bookings
          </Link>
        </div>
      </section>
    </main>
  );
}

export default PaymentResult;