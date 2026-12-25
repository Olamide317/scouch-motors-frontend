import { apiRequest } from "./api";

export function initializeTestPayment(bookingId) {
  return apiRequest(
    `/api/payments/test/bookings/${encodeURIComponent(bookingId)}/initialize`,
    {
      method: "POST",
      authenticated: true,
    },
  );
}

export function verifyTestPayment(reference) {
  return apiRequest(
    `/api/payments/test/${encodeURIComponent(reference)}/verify`,
    {
      authenticated: true,
    },
  );
}

export function getMyTestPayments() {
  return apiRequest("/api/payments/test/my", {
    authenticated: true,
  });
}

export function getAdminTestPayments({
  page = 1,
  limit = 15,
  reconciliationStatus,
  status,
  settlementStatus,
  bookingId,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });

  if (reconciliationStatus && reconciliationStatus !== "all") {
    params.set("reconciliationStatus", reconciliationStatus);
  }
  if (status && status !== "all") {
    params.set("status", status);
  }
  if (settlementStatus && settlementStatus !== "all") {
    params.set("settlementStatus", settlementStatus);
  }
  if (bookingId) {
    params.set("bookingId", bookingId);
  }

  return apiRequest(`/api/payments/admin/test?${params.toString()}`, {
    authenticated: true,
  });
}

export function getAdminTestPaymentDetails(reference) {
  return apiRequest(
    `/api/payments/admin/test/${encodeURIComponent(reference)}`,
    {
      authenticated: true,
    },
  );
}

export function reconcileAdminTestPayment(reference, { action, reason }) {
  return apiRequest(
    `/api/payments/admin/test/${encodeURIComponent(reference)}/reconcile`,
    {
      method: "POST",
      authenticated: true,
      body: { action, reason },
    },
  );
}
