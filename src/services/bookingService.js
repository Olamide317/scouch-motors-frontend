import { apiRequest } from "./api";

export function getRentalQuote({ vehicleId, pickupAt, returnAt }) {
  return apiRequest("/api/bookings/quote", {
    method: "POST",
    body: { vehicleId, pickupAt, returnAt },
  });
}

export function getRentalAvailability({ vehicleId, pickupAt, returnAt }) {
  const params = new URLSearchParams({
    pickupAt,
    returnAt,
  });

  return apiRequest(
    `/api/vehicles/${encodeURIComponent(vehicleId)}/availability?${params.toString()}`,
  );
}

export function submitBookingRequest({ vehicleId, pickupAt, returnAt }) {
  return apiRequest("/api/bookings", {
    method: "POST",
    authenticated: true,
    body: {
      vehicleId,
      pickupAt,
      returnAt,
      pickupLocation: { type: "office" },
      returnLocation: { type: "office" },
    },
  });
}

export function getMyBookings({ page = 1, limit = 10 } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });

  return apiRequest(`/api/bookings/my?${params.toString()}`, {
    authenticated: true,
  });
}

export function getMyBookingById(bookingId) {
  return apiRequest(`/api/bookings/${encodeURIComponent(bookingId)}`, {
    authenticated: true,
  });
}

export function cancelMyBooking(bookingId, reason = "") {
  const trimmed = typeof reason === "string" ? reason.trim() : "";

  return apiRequest(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    method: "PATCH",
    authenticated: true,
    ...(trimmed ? { body: { reason: trimmed } } : {}),
  });
}

export function acquireCheckoutLock(bookingId) {
  return apiRequest(
    `/api/bookings/${encodeURIComponent(bookingId)}/checkout/lock`,
    {
      method: "POST",
      authenticated: true,
    },
  );
}

export function releaseCheckoutLock(bookingId, lockToken) {
  return apiRequest(
    `/api/bookings/${encodeURIComponent(bookingId)}/checkout/release`,
    {
      method: "POST",
      authenticated: true,
      body: { lockToken },
    },
  );
}