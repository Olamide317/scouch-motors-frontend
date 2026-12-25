import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { RefreshCw } from "lucide-react";

import SandboxVerificationPanel from "../components/SandboxVerificationPanel";
import {
  acquireCheckoutLock,
  cancelMyBooking,
  getMyBookingById,
  getMyBookings,
  releaseCheckoutLock,
} from "../services/bookingService";
import {
  getMyTestPayments,
  initializeTestPayment,
  verifyTestPayment,
} from "../services/paymentService";
import { getDemoBookingVerificationPreview } from "../services/verificationService";

const PER_PAGE = 10;
const LOCK_STORAGE_KEY = "scouch_checkout_locks";

function readStoredLocks() {
  try {
    const raw = sessionStorage.getItem(LOCK_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveStoredLock(bookingId, lockData) {
  try {
    const current = readStoredLocks();
    if (lockData) {
      current[bookingId] = lockData;
    } else {
      delete current[bookingId];
    }
    sessionStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

function formatNaira(amount) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(amount ?? 0);
}

function formatDate(value) {
  if (!value) return "Unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  return date.toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function statusLabel(value) {
  if (!value) return "Unknown";
  if (value === "sandbox_matched") return "Sandbox Matched (Demo)";
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const bookingBadgeClasses = {
  requested: "bg-amber-50 text-amber-800",
  provisionally_approved: "bg-blue-50 text-blue-800",
  awaiting_payment: "bg-[#C2E8FF]/60 text-[#233D4D]",
  confirmed: "bg-emerald-50 text-emerald-800",
  in_progress: "bg-indigo-50 text-indigo-800",
  completed: "bg-emerald-50 text-emerald-800",
  rejected: "bg-red-50 text-red-700",
  cancelled: "bg-[#EAECF0] text-[#233D4D]",
  expired: "bg-[#EAECF0] text-[#3D3D3D]",
};

const UNRESOLVED_PAYMENT_STATUSES = new Set([
  "created",
  "initialized",
  "pending",
]);

function extractSubmittedBookingId(locationState) {
  if (!locationState || typeof locationState !== "object") {
    return null;
  }

  const rawId = locationState.bookingSubmittedId;
  if (typeof rawId !== "string") {
    return null;
  }

  const trimmed = rawId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function MyBookings() {
  const location = useLocation();
  const navigate = useNavigate();

  const [submittedBookingId, setSubmittedBookingId] = useState(() =>
    extractSubmittedBookingId(location.state),
  );

  useEffect(() => {
    if (!extractSubmittedBookingId(location.state)) {
      return;
    }

    const remainingState = { ...location.state };
    delete remainingState.bookingSubmittedId;

    navigate(
      {
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
      },
      {
        replace: true,
        state:
          Object.keys(remainingState).length > 0 ? remainingState : null,
      },
    );
  }, [
    location.hash,
    location.pathname,
    location.search,
    location.state,
    navigate,
  ]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    total: 0,
    totalPages: 0,
  });
  const [bookings, setBookings] = useState([]);
  const [testPayments, setTestPayments] = useState({});
  const [demoPreviews, setDemoPreviews] = useState({});
  const [storedLocks, setStoredLocks] = useState(() => readStoredLocks());

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [testPaymentsAvailable, setTestPaymentsAvailable] = useState(false);

  const [busyBookingId, setBusyBookingId] = useState(null);
  const [busyAction, setBusyAction] = useState("");
  const [bookingFeedback, setBookingFeedback] = useState({});

  const [cancellingId, setCancellingId] = useState(null);
  const [cancelReason, setCancelReason] = useState("");

  const actionLockRef = useRef(false);

  const loadBookingsAndPayments = useCallback(async (targetPage = page) => {
    setLoading(true);
    try {
      const bookingResult = await getMyBookings({
        page: targetPage,
        limit: PER_PAGE,
      });

      if (
        bookingResult?.success !== true ||
        !Array.isArray(bookingResult.bookings)
      ) {
        throw new Error("Unexpected booking history response.");
      }

      const loadedBookings = bookingResult.bookings;
      setBookings(loadedBookings);
      setPagination({
        page: Number(bookingResult.pagination?.page) || targetPage,
        total: Number(bookingResult.pagination?.total) || loadedBookings.length,
        totalPages: Number(bookingResult.pagination?.totalPages) || 1,
      });
      setError("");

      // Test-payment history is optional and must not block bookings from loading.
      try {
        const paymentResult = await getMyTestPayments();

        if (
          paymentResult?.success !== true ||
          !Array.isArray(paymentResult.payments)
        ) {
          throw new Error("Unexpected test-payment history response.");
        }

        const paymentMap = {};
        for (const payment of paymentResult.payments) {
          const bookingId = payment.bookingId;
          if (!bookingId) continue;

          if (
            !paymentMap[bookingId] ||
            (paymentMap[bookingId].status !== "success" &&
              payment.status === "success")
          ) {
            paymentMap[bookingId] = payment;
          }
        }

        setTestPayments(paymentMap);
        setTestPaymentsAvailable(true);
      } catch (paymentErr) {
        setTestPayments({});
        setTestPaymentsAvailable(false);
        console.warn(
          "Test-payment history is currently unavailable:",
          paymentErr.message,
        );
      }

      // Fetch read-only demo verification preview for checkout-eligible bookings.
      const previewCandidates = loadedBookings.filter((booking) =>
        ["provisionally_approved", "awaiting_payment"].includes(booking.status),
      );

      if (previewCandidates.length > 0) {
        const previewResults = await Promise.allSettled(
          previewCandidates.map((booking) =>
            getDemoBookingVerificationPreview(booking._id),
          ),
        );

        const nextPreviews = {};
        previewCandidates.forEach((booking, index) => {
          const res = previewResults[index];
          if (res.status === "fulfilled" && res.value?.demoVerification) {
            nextPreviews[booking._id] = res.value.demoVerification;
          }
        });
        setDemoPreviews(nextPreviews);
      } else {
        setDemoPreviews({});
      }
    } catch (err) {
      setError(err.message || "Unable to load bookings.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    loadBookingsAndPayments(page);
  }, [loadBookingsAndPayments, page]);

  async function refreshSingleBooking(bookingId) {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setBusyBookingId(bookingId);
    setBusyAction("refresh");
    setBookingFeedback((prev) => ({ ...prev, [bookingId]: null }));

    try {
      const [bookingRes, paymentRes, previewRes] = await Promise.allSettled([
        getMyBookingById(bookingId),
        getMyTestPayments(),
        getDemoBookingVerificationPreview(bookingId),
      ]);

      if (bookingRes.status === "rejected") {
        throw bookingRes.reason;
      }

      const freshBooking = bookingRes.value?.booking;
      if (freshBooking) {
        setBookings((prev) =>
          prev.map((item) => (item._id === bookingId ? freshBooking : item)),
        );
      }

      if (
        paymentRes.status === "fulfilled" &&
        Array.isArray(paymentRes.value?.payments)
      ) {
        const paymentMap = {};
        for (const payment of paymentRes.value.payments) {
          if (!payment.bookingId) continue;
          if (
            !paymentMap[payment.bookingId] ||
            (paymentMap[payment.bookingId].status !== "success" &&
              payment.status === "success")
          ) {
            paymentMap[payment.bookingId] = payment;
          }
        }
        setTestPayments(paymentMap);
        setTestPaymentsAvailable(true);
      }

      if (previewRes.status === "fulfilled" && previewRes.value?.demoVerification) {
        setDemoPreviews((prev) => ({
          ...prev,
          [bookingId]: previewRes.value.demoVerification,
        }));
      }

      setBookingFeedback((prev) => ({
        ...prev,
        [bookingId]: { type: "info", text: "Booking details refreshed." },
      }));
    } catch (err) {
      setBookingFeedback((prev) => ({
        ...prev,
        [bookingId]: {
          type: "error",
          text: err.message || "Unable to refresh booking details.",
        },
      }));
    } finally {
      actionLockRef.current = false;
      setBusyBookingId(null);
      setBusyAction("");
    }
  }

  async function handleCancelBooking(bookingId) {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setBusyBookingId(bookingId);
    setBusyAction("cancel");
    setBookingFeedback((prev) => ({ ...prev, [bookingId]: null }));

    try {
      const result = await cancelMyBooking(bookingId, cancelReason);
      saveStoredLock(bookingId, null);
      setStoredLocks(readStoredLocks());
      setCancellingId(null);
      setCancelReason("");

      setBookingFeedback((prev) => ({
        ...prev,
        [bookingId]: {
          type: "info",
          text: result?.message || "Booking cancelled successfully.",
        },
      }));

      await loadBookingsAndPayments(page);
    } catch (err) {
      setBookingFeedback((prev) => ({
        ...prev,
        [bookingId]: {
          type: "error",
          text: err.message || "Unable to cancel this booking.",
        },
      }));
      // Reload in case the backend transitioned the booking to expired.
      await loadBookingsAndPayments(page);
    } finally {
      actionLockRef.current = false;
      setBusyBookingId(null);
      setBusyAction("");
    }
  }

  async function handlePaystackCheckout(bookingId) {
    if (actionLockRef.current || busyBookingId) return;
    if (testPayments[bookingId]?.status === "success") return;

    actionLockRef.current = true;
    setBusyBookingId(bookingId);
    setBusyAction("checkout");
    setBookingFeedback((prev) => ({ ...prev, [bookingId]: null }));

    try {
      // 1. Acquire or reuse an active checkout lock on the backend.
      const lockResult = await acquireCheckoutLock(bookingId);
      const lockInfo = lockResult?.lock;

      if (lockInfo?.lockToken) {
        saveStoredLock(bookingId, {
          lockToken: lockInfo.lockToken,
          expiresAt: lockInfo.expiresAt,
        });
        setStoredLocks(readStoredLocks());
      }

      if (lockResult?.booking) {
        setBookings((prev) =>
          prev.map((item) =>
            item._id === bookingId
              ? { ...item, ...lockResult.booking, _id: item._id }
              : item,
          ),
        );
      }

      // 2. Initialize Paystack test mode transaction using the active lock.
      const paymentResult = await initializeTestPayment(bookingId);
      const checkoutUrl = new URL(paymentResult?.payment?.authorizationUrl);

      if (
        checkoutUrl.protocol !== "https:" ||
        checkoutUrl.hostname !== "checkout.paystack.com"
      ) {
        throw new Error("Invalid Paystack checkout URL.");
      }

      window.location.assign(checkoutUrl.href);
    } catch (err) {
      // Clear stale local lock if backend reported lock/expiration conflict.
      if (err?.status === 409) {
        saveStoredLock(bookingId, null);
        setStoredLocks(readStoredLocks());
      }

      setBookingFeedback((prev) => ({
        ...prev,
        [bookingId]: {
          type: "error",
          text: err.message || "Unable to start Paystack test checkout.",
        },
      }));

      await loadBookingsAndPayments(page);
    } finally {
      actionLockRef.current = false;
      setBusyBookingId(null);
      setBusyAction("");
    }
  }

  async function handleReleaseLock(bookingId) {
    const lock = storedLocks[bookingId];
    if (!lock?.lockToken || actionLockRef.current) return;

    actionLockRef.current = true;
    setBusyBookingId(bookingId);
    setBusyAction("release");
    setBookingFeedback((prev) => ({ ...prev, [bookingId]: null }));

    try {
      const result = await releaseCheckoutLock(bookingId, lock.lockToken);
      saveStoredLock(bookingId, null);
      setStoredLocks(readStoredLocks());

      setBookingFeedback((prev) => ({
        ...prev,
        [bookingId]: {
          type: "info",
          text: result?.message || "Checkout hold released.",
        },
      }));

      await loadBookingsAndPayments(page);
    } catch (err) {
      if (err?.status === 404) {
        saveStoredLock(bookingId, null);
        setStoredLocks(readStoredLocks());
      }

      setBookingFeedback((prev) => ({
        ...prev,
        [bookingId]: {
          type: "error",
          text: err.message || "Unable to release checkout hold.",
        },
      }));
    } finally {
      actionLockRef.current = false;
      setBusyBookingId(null);
      setBusyAction("");
    }
  }

  async function handleVerifyPendingPayment(bookingId, reference) {
    if (!reference || actionLockRef.current) return;

    actionLockRef.current = true;
    setBusyBookingId(bookingId);
    setBusyAction("verify");
    setBookingFeedback((prev) => ({ ...prev, [bookingId]: null }));

    try {
      const result = await verifyTestPayment(reference);

      setBookingFeedback((prev) => ({
        ...prev,
        [bookingId]: {
          type: result?.reconciliationRequired ? "error" : "info",
          text: result?.reconciliationRequired
            ? `Reconciliation required: ${(result.reconciliationReason || "conflict detected").replaceAll("_", " ")}`
            : `Transaction verification outcome: ${statusLabel(result?.outcome || result?.payment?.status)}`,
        },
      }));

      await loadBookingsAndPayments(page);
    } catch (err) {
      setBookingFeedback((prev) => ({
        ...prev,
        [bookingId]: {
          type: "error",
          text: err.message || "Unable to verify test payment status.",
        },
      }));
    } finally {
      actionLockRef.current = false;
      setBusyBookingId(null);
      setBusyAction("");
    }
  }

  const anyNotRequired = Object.values(demoPreviews).some(
    (preview) => preview?.status === "not_required",
  );

  return (
    <main className="min-h-[60vh] bg-white px-5 py-12 sm:px-8 lg:px-[4.05%]">
      <div className="mx-auto max-w-[1100px]">
        {/* PAGE HEADER */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-[#233D4D]">My Bookings</h1>

            <p className="mt-2 text-[#3D3D3D]/65">
              View your rental requests, complete sandbox verification, and
              manage Paystack test mode checkout.
            </p>
          </div>

          <button
            type="button"
            onClick={() => loadBookingsAndPayments(page)}
            disabled={loading || Boolean(busyBookingId)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#EAECF0] bg-white px-4 py-2 text-sm font-semibold text-[#233D4D] hover:bg-[#EAECF0] disabled:opacity-50"
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>

        {/* BOOKING SUBMISSION CONFIRMATION */}
        {submittedBookingId && (
          <div
            role="status"
            className="mt-6 flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900 sm:p-5"
          >
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-emerald-950">
                Booking request submitted successfully
              </p>
              <p className="mt-1 break-words text-emerald-900">
                Your rental request (Booking ID:{" "}
                <span className="font-semibold">{submittedBookingId}</span>) has
                been received and is awaiting administrator review and
                provisional approval.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setSubmittedBookingId(null)}
              aria-label="Dismiss booking confirmation"
              className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#233D4D] transition-colors hover:bg-emerald-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* SANDBOX VERIFICATION MODULE */}
        <SandboxVerificationPanel
          verificationNotRequired={anyNotRequired}
          onVerificationUpdated={() => loadBookingsAndPayments(page)}
        />

        {/* LOADING STATE */}
        {loading && (
          <p role="status" className="mt-10 text-[#233D4D]">
            Loading bookings...
          </p>
        )}

        {/* ERROR STATE */}
        {error && (
          <div
            role="alert"
            className="mt-8 rounded-xl bg-red-50 p-5 text-red-700"
          >
            {error}{" "}
            <Link to="/login" className="underline">
              Sign in again
            </Link>
          </div>
        )}

        {/* EMPTY BOOKINGS STATE */}
        {!loading && !error && bookings.length === 0 && (
          <div className="mt-10 rounded-2xl bg-[#EAECF0] p-8">
            <p className="text-[#233D4D]">No bookings found.</p>

            <Link
              to="/vehicles"
              className="mt-4 inline-block font-semibold text-[#F87927]"
            >
              Browse Vehicles
            </Link>
          </div>
        )}

        {/* BOOKING LIST */}
        {!loading && !error && bookings.length > 0 && (
          <div className="mt-10 space-y-6">
            {bookings.map((booking) => {
              const bookingId = booking._id;
              const testPayment = testPayments[bookingId];
              const preview = demoPreviews[bookingId];
              const localLock = storedLocks[bookingId];
              const feedback = bookingFeedback[bookingId];
              const isBusy = busyBookingId === bookingId;

              const pickupAt = booking.rentalPeriod?.pickupAt
                ? new Date(booking.rentalPeriod.pickupAt)
                : null;
              const pickupInFuture =
                pickupAt && !Number.isNaN(pickupAt.getTime())
                  ? pickupAt > new Date()
                  : false;

              const holdExpiresAt = booking.holdExpiresAt
                ? new Date(booking.holdExpiresAt)
                : null;
              const holdExpired =
                booking.status === "awaiting_payment" &&
                holdExpiresAt &&
                !Number.isNaN(holdExpiresAt.getTime()) &&
                holdExpiresAt <= new Date();

              const hasSuccessfulTestPayment =
                testPayment?.status === "success";
              const hasUnresolvedTestPayment =
                Boolean(testPayment) &&
                UNRESOLVED_PAYMENT_STATUSES.has(testPayment.status);
              const needsReconciliation =
                booking.reconciliationStatus === "required" ||
                testPayment?.reconciliationStatus === "required";

              // Only permit checkout when backend state allows lock + initialize.
              const canStartTestPayment =
                ["provisionally_approved", "awaiting_payment"].includes(
                  booking.status,
                ) &&
                ["unpaid", "failed"].includes(booking.paymentStatus) &&
                pickupInFuture &&
                !hasSuccessfulTestPayment &&
                !hasUnresolvedTestPayment &&
                !needsReconciliation;

              const canCancel =
                ["requested", "provisionally_approved", "awaiting_payment"].includes(
                  booking.status,
                ) &&
                booking.paymentStatus !== "paid" &&
                booking.paymentStatus !== "pending" &&
                !hasSuccessfulTestPayment &&
                !hasUnresolvedTestPayment &&
                !needsReconciliation;

              const canReleaseLock =
                booking.status === "awaiting_payment" &&
                Boolean(localLock?.lockToken) &&
                !holdExpired &&
                booking.paymentStatus !== "pending" &&
                !hasUnresolvedTestPayment &&
                !hasSuccessfulTestPayment;

              const canVerifyPendingPayment =
                testPaymentsAvailable &&
                Boolean(testPayment?.reference) &&
                (hasUnresolvedTestPayment || booking.paymentStatus === "pending") &&
                !needsReconciliation;

              const vehicleName = [
                booking.vehicle?.year,
                booking.vehicle?.brand ?? "Vehicle",
                booking.vehicle?.model ?? "",
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <article
                  key={bookingId}
                  className="rounded-2xl border border-[#EAECF0] p-6"
                >
                  {/* HEADER */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold text-[#233D4D]">
                        {vehicleName}
                      </h2>

                      <p className="mt-1 break-all text-xs text-[#3D3D3D]/65">
                        Booking ID: {bookingId}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          bookingBadgeClasses[booking.status] ||
                          "bg-[#EAECF0] text-[#233D4D]"
                        }`}
                      >
                        {statusLabel(booking.status)}
                      </span>

                      <button
                        type="button"
                        onClick={() => refreshSingleBooking(bookingId)}
                        disabled={Boolean(busyBookingId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#EAECF0] px-3 py-1 text-xs font-semibold text-[#233D4D] hover:bg-[#EAECF0] disabled:opacity-50"
                      >
                        <RefreshCw size={12} />
                        {isBusy && busyAction === "refresh"
                          ? "Refreshing..."
                          : "Refresh"}
                      </button>
                    </div>
                  </div>

                  {/* RENTAL PERIOD & ARRANGEMENT */}
                  <div className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#3D3D3D]/60">
                        Rental Period
                      </p>
                      <p className="mt-1 text-[#233D4D]">
                        Pickup: {formatDate(booking.rentalPeriod?.pickupAt)}
                      </p>
                      <p className="text-[#233D4D]">
                        Return: {formatDate(booking.rentalPeriod?.returnAt)}
                      </p>
                      <p className="mt-1 text-xs text-[#3D3D3D]/65">
                        {booking.pricing?.rentalDays ?? "—"} day(s) · Office
                        pickup & return
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#3D3D3D]/60">
                        Verification
                      </p>
                      <p className="mt-1 font-medium text-[#233D4D]">
                        {statusLabel(booking.verificationStatus)}
                      </p>
                      {preview && (
                        <p className="mt-1 text-xs text-[#3D3D3D]/65">
                          Sandbox preview:{" "}
                          {preview.status === "simulated_match"
                            ? "Ready (sandbox_matched)"
                            : preview.status === "not_required"
                              ? "Not required by policy"
                              : "Complete sandbox verification above"}
                        </p>
                      )}
                    </div>

                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#3D3D3D]/60">
                        Payment Status
                      </p>
                      <p className="mt-1 font-medium text-[#233D4D]">
                        {statusLabel(booking.paymentStatus)}
                      </p>
                      {booking.confirmedPaymentReference && (
                        <p className="mt-1 break-all text-xs text-[#3D3D3D]/65">
                          Ref: {booking.confirmedPaymentReference}
                        </p>
                      )}
                    </div>

                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#3D3D3D]/60">
                        Total Rental Price
                      </p>
                      <p className="mt-1 text-lg font-bold text-[#233D4D]">
                        {formatNaira(booking.pricing?.totalAmount)}
                      </p>
                      <p className="mt-1 text-xs text-[#3D3D3D]/60">
                        Server-calculated quotation
                      </p>
                    </div>
                  </div>

                  {/* HOLD EXPIRY NOTICE */}
                  {booking.status === "awaiting_payment" &&
                    booking.holdExpiresAt && (
                      <div
                        className={`mt-4 rounded-xl p-3 text-xs leading-5 ${
                          holdExpired
                            ? "bg-amber-50 text-amber-900"
                            : "bg-[#C2E8FF]/30 text-[#233D4D]"
                        }`}
                      >
                        {holdExpired
                          ? `Your previous checkout hold expired at ${formatDate(booking.holdExpiresAt)}. Click Pay with Paystack (Test Mode) to acquire a new hold if the vehicle is still available.`
                          : `Vehicle hold active until ${formatDate(booking.holdExpiresAt)}.`}
                      </div>
                    )}

                  {/* REJECTION / CANCELLATION / EXPIRY NOTICES */}
                  {booking.status === "rejected" && (
                    <div className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">
                      <p className="font-semibold">Booking request rejected</p>
                      {booking.rejectionReason && (
                        <p className="mt-1">Reason: {booking.rejectionReason}</p>
                      )}
                    </div>
                  )}

                  {booking.status === "cancelled" && (
                    <div className="mt-4 rounded-xl bg-[#F7F8FA] p-4 text-sm text-[#233D4D]">
                      <p className="font-semibold">
                        Booking cancelled
                        {booking.cancelledAt
                          ? ` on ${formatDate(booking.cancelledAt)}`
                          : ""}
                      </p>
                      {booking.cancellationReason && (
                        <p className="mt-1 text-[#3D3D3D]/75">
                          Reason: {booking.cancellationReason}
                        </p>
                      )}
                    </div>
                  )}

                  {booking.status === "expired" && (
                    <div className="mt-4 rounded-xl bg-[#F7F8FA] p-4 text-sm text-[#3D3D3D]">
                      This unconfirmed booking expired because the pickup time
                      passed. Submit a new booking request if you still need a
                      vehicle.
                    </div>
                  )}

                  {/* RECONCILIATION WARNING */}
                  {needsReconciliation && (
                    <div
                      role="alert"
                      className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
                    >
                      <p className="font-semibold">
                        Payment Reconciliation Required
                      </p>
                      <p className="mt-1">
                        A Paystack test transaction could not automatically
                        confirm this reservation
                        {booking.reconciliationReason ||
                        testPayment?.reconciliationReason
                          ? ` (${String(
                              booking.reconciliationReason ||
                                testPayment?.reconciliationReason ||
                                "",
                            ).replaceAll("_", " ")})`
                          : ""}
                        . An administrator must review and reconcile this
                        payment before further checkout actions.
                      </p>
                      {(booking.reconciliationPaymentReference ||
                        testPayment?.reference) && (
                        <p className="mt-1 break-all text-xs">
                          Reference:{" "}
                          {booking.reconciliationPaymentReference ||
                            testPayment?.reference}
                        </p>
                      )}
                    </div>
                  )}

                  {/* PAYSTACK TEST PAYMENT STATUS */}
                  <div className="mt-5 rounded-xl bg-[#F7F8FA] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#233D4D]">
                        Paystack Test Payment
                      </p>
                      <span className="rounded-full bg-[#EAECF0] px-2.5 py-0.5 text-[11px] font-semibold text-[#233D4D]">
                        Test Mode Only
                      </span>
                    </div>

                    {!testPaymentsAvailable ? (
                      <p className="mt-2 text-sm text-[#3D3D3D]/70">
                        Test payment history is currently unavailable. Your
                        booking information is unaffected.
                      </p>
                    ) : (
                      <>
                        {hasSuccessfulTestPayment ? (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="text-lg font-bold text-green-600"
                            >
                              ✓
                            </span>
                            <span className="text-sm font-semibold text-green-700">
                              Test Payment Verified ({statusLabel(testPayment.settlementStatus)})
                            </span>
                          </div>
                        ) : (
                          <p className="mt-2 text-sm text-[#3D3D3D]/75">
                            {testPayment
                              ? `Latest attempt: ${statusLabel(testPayment.status)}${
                                  testPayment.reference
                                    ? ` (${testPayment.reference})`
                                    : ""
                                }`
                              : "No test payment attempt yet."}
                          </p>
                        )}

                        {testPayment?.verifiedAt && (
                          <p className="mt-1 text-xs text-[#3D3D3D]/60">
                            Verified: {formatDate(testPayment.verifiedAt)}
                          </p>
                        )}

                        <p className="mt-2 text-xs text-[#3D3D3D]/60">
                          Paystack Test Mode processes simulated test charges
                          only — no real money is debited.
                        </p>
                      </>
                    )}
                  </div>

                  {/* PER-BOOKING FEEDBACK */}
                  {feedback && (
                    <p
                      role={feedback.type === "error" ? "alert" : "status"}
                      className={`mt-4 rounded-xl p-3 text-sm ${
                        feedback.type === "error"
                          ? "bg-red-50 text-red-700"
                          : "bg-[#C2E8FF]/30 text-[#233D4D]"
                      }`}
                    >
                      {feedback.text}
                    </p>
                  )}

                  {/* ACTIONS */}
                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    {testPaymentsAvailable && canStartTestPayment && (
                      <button
                        type="button"
                        onClick={() => handlePaystackCheckout(bookingId)}
                        disabled={Boolean(busyBookingId)}
                        className="min-h-11 rounded-xl bg-[#233D4D] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#34596F] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isBusy && busyAction === "checkout"
                          ? "Locking & Opening Paystack..."
                          : "Pay with Paystack (Test Mode)"}
                      </button>
                    )}

                    {canVerifyPendingPayment && (
                      <button
                        type="button"
                        onClick={() =>
                          handleVerifyPendingPayment(
                            bookingId,
                            testPayment.reference,
                          )
                        }
                        disabled={Boolean(busyBookingId)}
                        className="min-h-11 rounded-xl bg-[#F87927] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#E96D1B] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isBusy && busyAction === "verify"
                          ? "Verifying..."
                          : "Verify Test Payment Status"}
                      </button>
                    )}

                    {canReleaseLock && (
                      <button
                        type="button"
                        onClick={() => handleReleaseLock(bookingId)}
                        disabled={Boolean(busyBookingId)}
                        className="min-h-11 rounded-xl border border-[#EAECF0] bg-white px-5 py-2.5 text-sm font-semibold text-[#233D4D] hover:bg-[#EAECF0] disabled:opacity-50"
                      >
                        {isBusy && busyAction === "release"
                          ? "Releasing Hold..."
                          : "Release Checkout Hold"}
                      </button>
                    )}

                    {canCancel && cancellingId !== bookingId && (
                      <button
                        type="button"
                        onClick={() => {
                          setCancellingId(bookingId);
                          setCancelReason("");
                        }}
                        disabled={Boolean(busyBookingId)}
                        className="min-h-11 rounded-xl border border-red-200 bg-white px-5 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        Cancel Booking
                      </button>
                    )}
                  </div>

                  {booking.status === "requested" && (
                    <p className="mt-3 text-xs text-[#3D3D3D]/65">
                      Checkout becomes available once an administrator
                      provisionally approves this request and verification is
                      satisfied.
                    </p>
                  )}

                  {canStartTestPayment &&
                    preview?.status === "not_ready" &&
                    booking.verificationStatus !== "approved" && (
                      <p className="mt-3 text-xs text-[#F87927]">
                        Sandbox verification is required before Paystack
                        checkout can be initialized. Use the Sandbox Verification
                        panel above first.
                      </p>
                    )}

                  {/* INLINE CANCELLATION FORM */}
                  {cancellingId === bookingId && (
                    <div className="mt-4 rounded-xl border border-red-200 bg-red-50/50 p-4">
                      <label
                        htmlFor={`cancel-reason-${bookingId}`}
                        className="block text-sm font-semibold text-[#233D4D]"
                      >
                        Cancellation reason (optional)
                      </label>
                      <textarea
                        id={`cancel-reason-${bookingId}`}
                        rows={2}
                        maxLength={500}
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Optional reason for cancelling this booking..."
                        className="mt-2 w-full rounded-xl border border-[#CBD5DF] bg-white px-3 py-2 text-sm text-[#233D4D] outline-none focus:border-[#F87927]"
                      />
                      <div className="mt-3 flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={() => handleCancelBooking(bookingId)}
                          disabled={Boolean(busyBookingId)}
                          className="min-h-10 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                        >
                          {isBusy && busyAction === "cancel"
                            ? "Cancelling..."
                            : "Confirm Cancellation"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCancellingId(null);
                            setCancelReason("");
                          }}
                          disabled={Boolean(busyBookingId)}
                          className="min-h-10 rounded-xl border border-[#EAECF0] bg-white px-4 py-2 text-sm font-semibold text-[#233D4D] hover:bg-[#EAECF0]"
                        >
                          Keep Booking
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* PAGINATION */}
        {!loading && !error && pagination.totalPages > 1 && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EAECF0] bg-white p-4">
            <p className="text-sm text-[#233D4D]">
              Page {pagination.page} of {pagination.totalPages} (
              {pagination.total} total)
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1 || Boolean(busyBookingId)}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-[#EAECF0] px-4 py-2 text-sm font-semibold text-[#233D4D] disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={
                  pagination.page >= pagination.totalPages ||
                  Boolean(busyBookingId)
                }
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-[#EAECF0] px-4 py-2 text-sm font-semibold text-[#233D4D] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default MyBookings;
