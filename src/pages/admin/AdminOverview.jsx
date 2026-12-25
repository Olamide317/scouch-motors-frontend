import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  AlertTriangle,
  CalendarDays,
  CarFront,
  CreditCard,
  Mail,
  RefreshCw,
  Wrench,
} from "lucide-react";

import { apiRequest } from "../../services/api";

const BOOKING_STATUS_ITEMS = [
  { key: "requested", label: "Requested" },
  { key: "provisionally_approved", label: "Provisionally Approved" },
  { key: "awaiting_payment", label: "Awaiting Payment" },
  { key: "confirmed", label: "Confirmed" },
  { key: "in_progress", label: "In Progress" },
  { key: "completed", label: "Completed" },
  { key: "rejected", label: "Rejected" },
  { key: "cancelled", label: "Cancelled" },
  { key: "expired", label: "Expired" },
];

const BOOKING_BADGE_CLASSES = {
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

function statusLabel(value) {
  if (!value) return "Unknown";
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatNaira(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    return "₦0.00";
  }

  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatNairaFromKobo(amountKobo) {
  if (typeof amountKobo !== "number" || !Number.isFinite(amountKobo)) {
    return "₦0.00";
  }

  return formatNaira(Math.round(amountKobo) / 100);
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

function AdminOverview() {
  const [refreshId, setRefreshId] = useState(0);
  const [snapshot, setSnapshot] = useState({
    refreshId: -1,
    summary: null,
    error: "",
  });

  useEffect(() => {
    let active = true;

    async function loadOverview() {
      try {
        const result = await apiRequest("/api/admin/dashboard/summary", {
          authenticated: true,
        });

        if (!active) return;

        if (result?.success !== true || !result?.summary) {
          throw new Error("Invalid dashboard summary response.");
        }

        setSnapshot({
          refreshId,
          summary: result.summary,
          error: "",
        });
      } catch (err) {
        if (!active) return;

        setSnapshot({
          refreshId,
          summary: null,
          error: err.message || "Unable to load dashboard summary.",
        });
      }
    }

    loadOverview();

    return () => {
      active = false;
    };
  }, [refreshId]);

  const loading = snapshot.refreshId !== refreshId;
  const summary = loading ? null : snapshot.summary;
  const error = loading ? "" : snapshot.error;

  const vehicles = summary?.vehicles ?? null;
  const bookings = summary?.bookings ?? null;
  const testPayments = summary?.paystackTestMode ?? null;
  const enquiries = summary?.enquiries ?? null;
  const recentBookings = Array.isArray(bookings?.recent) ? bookings.recent : [];

  const topMetrics = [
    {
      key: "vehicles",
      label: "Total Vehicles",
      icon: CarFront,
      value: vehicles?.total,
    },
    {
      key: "bookings",
      label: "Total Bookings",
      icon: CalendarDays,
      value: bookings?.total,
    },
    {
      key: "contacts",
      label: "Contact Enquiries",
      icon: Mail,
      value: enquiries?.contact,
    },
    {
      key: "repairs",
      label: "Repair Enquiries",
      icon: Wrench,
      value: enquiries?.repair,
    },
  ];

  const vehicleStats = [
    {
      key: "total",
      label: "Total Vehicles",
      value: vehicles?.total ?? 0,
      tone: "bg-[#F7F8FA] text-[#233D4D]",
    },
    {
      key: "available",
      label: "Available",
      value: vehicles?.available ?? 0,
      tone: "bg-emerald-50 text-emerald-800",
    },
    {
      key: "maintenance",
      label: "Maintenance",
      value: vehicles?.maintenance ?? 0,
      tone: "bg-amber-50 text-amber-800",
    },
    {
      key: "outOfService",
      label: "Out of Service",
      value: vehicles?.outOfService ?? 0,
      tone: "bg-red-50 text-red-700",
    },
    {
      key: "inactive",
      label: "Inactive",
      value: vehicles?.inactive ?? 0,
      tone: "bg-[#EAECF0] text-[#233D4D]",
    },
  ];

  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-[#233D4D]">
            Dashboard Overview
          </h1>

          <p className="mt-2 text-sm text-[#3D3D3D]/65">
            Monitor Scouch Motors fleet operations, bookings, and Paystack test
            mode transactions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRefreshId((id) => id + 1)}
          disabled={loading}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#EAECF0] bg-white px-4 py-3 text-sm font-semibold text-[#233D4D] hover:bg-[#EAECF0] disabled:opacity-50"
        >
          <RefreshCw size={17} />
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setRefreshId((id) => id + 1)}
            className="rounded-xl bg-white px-4 py-2 font-semibold text-[#233D4D] border border-red-200 hover:bg-red-100"
          >
            Try Again
          </button>
        </div>
      )}

      {/* TOP OPERATIONAL TOTALS */}
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {topMetrics.map((metric) => {
          const Icon = metric.icon;

          return (
            <article
              key={metric.key}
              className="rounded-2xl border border-[#EAECF0] bg-white p-6 shadow-sm"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#F87927]/10 text-[#F87927]">
                <Icon size={23} />
              </div>

              <h2 className="mt-5 text-sm font-medium text-[#3D3D3D]/70">
                {metric.label}
              </h2>

              <p className="mt-2 text-3xl font-bold text-[#233D4D]">
                {loading ? "..." : error ? "—" : (metric.value ?? 0)}
              </p>
            </article>
          );
        })}
      </div>

      {/* PAYSTACK TEST MODE STATISTICS */}
      <section className="rounded-2xl border border-[#C2E8FF] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-[#233D4D]">
                Paystack Test Mode Statistics
              </h2>
              <span className="rounded-full bg-[#C2E8FF]/70 px-3 py-1 text-xs font-semibold text-[#233D4D]">
                Test Mode Only — Not Real Revenue
              </span>
            </div>
            <p className="mt-2 max-w-3xl text-xs leading-6 text-[#3D3D3D]/75">
              These figures cover simulated Paystack test-mode transactions
              only, never actual business revenue. Only verified records with{" "}
              <span className="font-semibold text-[#233D4D]">
                provider: paystack
              </span>
              ,{" "}
              <span className="font-semibold text-[#233D4D]">
                environment: test
              </span>
              ,{" "}
              <span className="font-semibold text-[#233D4D]">
                status: success
              </span>
              , and{" "}
              <span className="font-semibold text-[#233D4D]">
                settlementStatus: confirmed
              </span>{" "}
              are counted. Pending, failed, abandoned, reconciliation-required,
              and legacy unsettled records are excluded.
            </p>
          </div>

          <Link
            to="/admin/reconciliation"
            className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-[#F87927] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E96D1B]"
          >
            <CreditCard size={16} />
            Payment Reconciliation
          </Link>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <article className="rounded-xl border border-[#EAECF0] bg-[#F7F8FA] p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#3D3D3D]/65">
              Confirmed Test Transactions
            </p>
            <p className="mt-2 text-3xl font-bold text-[#233D4D]">
              {loading ? "..." : error ? "—" : (testPayments?.confirmedCount ?? 0)}
            </p>
            <p className="mt-1 text-xs text-[#3D3D3D]/65">
              Settled sandbox transactions
            </p>
          </article>

          <article className="rounded-xl border border-[#EAECF0] bg-[#F7F8FA] p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#3D3D3D]/65">
              Total Confirmed Test Amount
            </p>
            <p className="mt-2 text-3xl font-bold text-[#233D4D]">
              {loading
                ? "..."
                : error
                  ? "—"
                  : formatNairaFromKobo(testPayments?.totalConfirmedAmountKobo ?? 0)}
            </p>
            <p className="mt-1 text-xs text-[#3D3D3D]/65">
              Simulated Paystack test volume (NGN)
            </p>
          </article>

          <article className="rounded-xl border border-[#EAECF0] bg-[#F7F8FA] p-5 sm:col-span-2 lg:col-span-1">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#3D3D3D]/65">
              {(testPayments?.reconciliationRequiredCount ?? 0) > 0 && (
                <AlertTriangle size={14} className="text-amber-700" />
              )}
              Needing Reconciliation
            </p>
            <p className="mt-2 text-3xl font-bold text-[#233D4D]">
              {loading
                ? "..."
                : error
                  ? "—"
                  : (testPayments?.reconciliationRequiredCount ?? 0)}
            </p>
            <p className="mt-1 text-xs text-[#3D3D3D]/65">
              Excluded from confirmed test totals
            </p>
          </article>
        </div>
      </section>

      {/* VEHICLE STATISTICS */}
      <section className="rounded-2xl border border-[#EAECF0] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#233D4D]">
              Vehicle Statistics
            </h2>
            <p className="mt-1 text-sm text-[#3D3D3D]/65">
              Current fleet breakdown by listing visibility and operational
              status.
            </p>
          </div>

          <Link
            to="/admin/vehicles"
            className="inline-flex min-h-10 items-center rounded-xl border border-[#EAECF0] bg-white px-4 py-2 text-sm font-semibold text-[#233D4D] hover:bg-[#EAECF0]"
          >
            Fleet Inventory
          </Link>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
          {vehicleStats.map((stat) => (
            <article key={stat.key} className={`rounded-xl p-4 ${stat.tone}`}>
              <p className="text-xs font-semibold uppercase tracking-wide opacity-80">
                {stat.label}
              </p>
              <p className="mt-2 text-2xl font-bold">
                {loading ? "..." : error ? "—" : stat.value}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* BOOKING STATISTICS & RECENT BOOKINGS */}
      <section className="rounded-2xl border border-[#EAECF0] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#233D4D]">
              Booking Statistics
            </h2>
            <p className="mt-1 text-sm text-[#3D3D3D]/65">
              Breakdown across every booking lifecycle status.
            </p>
          </div>

          <Link
            to="/admin/bookings"
            className="inline-flex min-h-10 items-center rounded-xl bg-[#233D4D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#34596F]"
          >
            Manage Bookings
          </Link>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
          {BOOKING_STATUS_ITEMS.map((item) => (
            <article
              key={item.key}
              className={`rounded-xl p-4 ${
                BOOKING_BADGE_CLASSES[item.key] || "bg-[#F7F8FA] text-[#233D4D]"
              }`}
            >
              <p className="text-xs font-semibold uppercase tracking-wide opacity-80">
                {item.label}
              </p>
              <p className="mt-2 text-2xl font-bold">
                {loading
                  ? "..."
                  : error
                    ? "—"
                    : (bookings?.byStatus?.[item.key] ?? 0)}
              </p>
            </article>
          ))}
        </div>

        <div className="mt-8 border-t border-[#EAECF0] pt-6">
          <h3 className="text-lg font-bold text-[#233D4D]">Recent Bookings</h3>
          <p className="mt-1 text-xs text-[#3D3D3D]/65">
            Latest 5 booking records (customer personal details are omitted from
            the overview summary).
          </p>

          {loading ? (
            <p role="status" className="mt-4 text-sm text-[#3D3D3D]/70">
              Loading recent bookings...
            </p>
          ) : error ? (
            <p className="mt-4 text-sm text-[#3D3D3D]/70">
              Recent bookings are unavailable until the dashboard summary loads.
            </p>
          ) : recentBookings.length === 0 ? (
            <div className="mt-4 rounded-xl border border-[#EAECF0] bg-[#F7F8FA] p-6 text-center text-sm text-[#3D3D3D]/70">
              No bookings have been recorded yet.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAECF0] text-xs uppercase tracking-wide text-[#3D3D3D]/60">
                    <th scope="col" className="px-3 py-3">
                      Vehicle / ID
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Rental Period
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Quoted Total
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Booking Status
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Payment
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {recentBookings.map((booking) => {
                    const vehicleName = booking.vehicle
                      ? [
                          booking.vehicle.year,
                          booking.vehicle.brand,
                          booking.vehicle.model,
                        ]
                          .filter(Boolean)
                          .join(" ")
                      : "Vehicle unavailable";

                    return (
                      <tr
                        key={booking.id}
                        className="border-b border-[#EAECF0] last:border-0"
                      >
                        <td className="px-3 py-3">
                          <p className="font-semibold text-[#233D4D]">
                            {vehicleName}
                          </p>
                          <p className="mt-0.5 break-all text-xs text-[#3D3D3D]/60">
                            {booking.id}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-xs text-[#3D3D3D]/80">
                          <p>Pickup: {formatDate(booking.rentalPeriod?.pickupAt)}</p>
                          <p className="mt-0.5">
                            Return: {formatDate(booking.rentalPeriod?.returnAt)}
                          </p>
                        </td>
                        <td className="px-3 py-3 font-semibold text-[#233D4D]">
                          {formatNaira(booking.totalAmount)}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                              BOOKING_BADGE_CLASSES[booking.status] ||
                              "bg-[#EAECF0] text-[#233D4D]"
                            }`}
                          >
                            {statusLabel(booking.status)}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-xs font-semibold text-[#233D4D]">
                          {statusLabel(booking.paymentStatus)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* MANAGEMENT WORKSPACE QUICK ACTIONS */}
      <div className="rounded-2xl border border-[#EAECF0] bg-white p-6">
        <h2 className="text-xl font-bold text-[#233D4D]">
          Management Workspace
        </h2>

        <p className="mt-2 max-w-2xl text-sm leading-7 text-[#3D3D3D]/70">
          All operational totals are loaded live from the Scouch Motors backend.
          Manage bookings, inspect Paystack test-mode reconciliation flags,
          update fleet availability, and review customer enquiries from the
          sections below.
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            to="/admin/bookings"
            className="rounded-xl bg-[#233D4D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#34596F]"
          >
            Manage Bookings
          </Link>
          <Link
            to="/admin/reconciliation"
            className="rounded-xl bg-[#F87927] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#E96D1B]"
          >
            Payment Reconciliation
          </Link>
          <Link
            to="/admin/vehicles"
            className="rounded-xl border border-[#EAECF0] bg-white px-4 py-2.5 text-sm font-semibold text-[#233D4D] hover:bg-[#EAECF0]"
          >
            Fleet Inventory
          </Link>
          <Link
            to="/admin/enquiries"
            className="rounded-xl border border-[#EAECF0] bg-white px-4 py-2.5 text-sm font-semibold text-[#233D4D] hover:bg-[#EAECF0]"
          >
            Enquiries
          </Link>
        </div>
      </div>
    </section>
  );
}

export default AdminOverview;
