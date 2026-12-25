import { apiRequest } from "./api";

export function getMyVerificationStatus() {
  return apiRequest("/api/verification/me", {
    authenticated: true,
  });
}

export function startSandboxVerification() {
  return apiRequest("/api/verification/start", {
    method: "POST",
    authenticated: true,
    body: {
      method: "nin",
      consentToDemo: true,
    },
  });
}

export function runSandboxVerification() {
  return apiRequest("/api/verification/demo/run", {
    method: "POST",
    authenticated: true,
  });
}

export function getDemoBookingVerificationPreview(bookingId) {
  return apiRequest(
    `/api/verification/demo/bookings/${encodeURIComponent(bookingId)}/preview`,
    {
      authenticated: true,
    },
  );
}
