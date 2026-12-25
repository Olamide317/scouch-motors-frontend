const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:3000"
).replace(/\/+$/, "");

const TOKEN_KEY = "scouch_access_token";
const USER_KEY = "scouch_auth_user";
const AUTH_CHANGED_EVENT = "scouch:auth-changed";

export class ApiError extends Error {
  constructor(message, { status = 0, data = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

const DEFAULT_ERROR_MESSAGES = {
  400: "The submitted request is invalid. Please check your entries.",
  401: "Your session has expired or is invalid. Please sign in again.",
  403: "You do not have permission to perform this action.",
  404: "The requested resource could not be found.",
  409: "This action conflicts with the current booking or vehicle state.",
  503: "The service is temporarily unavailable. Please try again shortly.",
};

function sanitizeErrorMessage(rawMessage, status) {
  if (typeof rawMessage !== "string" || !rawMessage.trim()) {
    return DEFAULT_ERROR_MESSAGES[status] || `Request failed (${status || "network"})`;
  }

  const trimmed = rawMessage.trim();

  // Never surface raw HTML pages or server stack traces in the UI.
  if (
    trimmed.startsWith("<") ||
    /\n\s*at\s+\S+/.test(trimmed) ||
    trimmed.length > 400
  ) {
    return DEFAULT_ERROR_MESSAGES[status] || "An unexpected server error occurred.";
  }

  return trimmed;
}

function pickSafeErrorData(data) {
  if (!data || typeof data !== "object") return null;

  const safe = {};
  const allowedFields = [
    "reason",
    "reference",
    "outcome",
    "idempotent",
    "reconciliationRequired",
    "reconciliationReason",
    "booking",
    "payment",
    "lock",
    "auditEntry",
  ];

  for (const field of allowedFields) {
    if (data[field] !== undefined) {
      safe[field] = data[field];
    }
  }

  return Object.keys(safe).length > 0 ? safe : null;
}

// Read the current authentication token.
export function getAccessToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

// Check whether a token is present.
export function isSignedIn() {
  return Boolean(getAccessToken());
}

// Return a stable string for React's
// useSyncExternalStore hook.
export function getStoredUserSnapshot() {
  if (!getAccessToken()) return null;

  return sessionStorage.getItem(USER_KEY);
}

// Allow components to observe authentication changes.
export function subscribeToAuthChanges(callback) {
  window.addEventListener(AUTH_CHANGED_EVENT, callback);

  return () => {
    window.removeEventListener(AUTH_CHANGED_EVENT, callback);
  };
}

function notifyAuthChanged() {
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
}

// Retain compatibility with existing code that
// only saves an access token.
export function saveAccessToken(token) {
  if (typeof token !== "string" || !token) {
    throw new Error("Invalid authentication token");
  }

  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.removeItem(USER_KEY);

  notifyAuthChanged();
}

// Save a complete authenticated session.
export function saveAuthSession(token, user) {
  if (typeof token !== "string" || !token) {
    throw new Error("Invalid authentication token");
  }

  if (
    typeof user?.firstName !== "string" ||
    typeof user?.lastName !== "string" ||
    !user.firstName.trim() ||
    !user.lastName.trim()
  ) {
    throw new Error("Invalid user profile received.");
  }

  const safeUser = {
    firstName: user.firstName.trim(),
    lastName: user.lastName.trim(),
  };

  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem(USER_KEY, JSON.stringify(safeUser));

  notifyAuthChanged();
}

// Update the saved profile from /api/auth/me.
// Never store passwords or other sensitive details.
export function saveAuthUser(user) {
  if (!getAccessToken()) return;

  if (
    typeof user?.firstName !== "string" ||
    typeof user?.lastName !== "string"
  ) {
    return;
  }

  const safeUser = {
    firstName: user.firstName.trim(),
    lastName: user.lastName.trim(),
  };

  if (!safeUser.firstName || !safeUser.lastName) {
    return;
  }

  const serialized = JSON.stringify(safeUser);

  if (sessionStorage.getItem(USER_KEY) !== serialized) {
    sessionStorage.setItem(USER_KEY, serialized);
    notifyAuthChanged();
  }
}

// Remove both token and profile information.
export function clearAccessToken() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);

  notifyAuthChanged();
}

// Central API request handler.
export async function apiRequest(
  path,
  { method = "GET", body, authenticated = false } = {},
) {
  const headers = {};
  let requestToken = null;

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (authenticated) {
    requestToken = getAccessToken();

    if (!requestToken) {
      throw new ApiError("Please sign in to continue.", { status: 401 });
    }

    headers.Authorization = `Bearer ${requestToken}`;
  }

  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ApiError(
      "Unable to connect to the Scouch Motors server. Please check your connection and try again.",
      { status: 0 },
    );
  }

  const data = await response.json().catch(() => null);

  if (!response.ok || data?.success === false) {
    // Only clear the session that made the request.
    if (
      response.status === 401 &&
      authenticated &&
      getAccessToken() === requestToken
    ) {
      clearAccessToken();
    }

    const message = sanitizeErrorMessage(data?.message, response.status);
    throw new ApiError(message, {
      status: response.status,
      data: pickSafeErrorData(data),
    });
  }

  return data;
}

export async function uploadMultipart(path, formData) {
  if (!(formData instanceof FormData)) {
    throw new ApiError("A valid upload form is required.", { status: 400 });
  }

  const token = getAccessToken();

  if (!token) {
    throw new ApiError("Please sign in to continue.", { status: 401 });
  }

  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });
  } catch {
    throw new ApiError(
      "Unable to connect to the Scouch Motors server. Please check your connection and try again.",
      { status: 0 },
    );
  }

  const data = await response.json().catch(() => null);

  if (!response.ok || data?.success === false) {
    if (response.status === 401 && getAccessToken() === token) {
      clearAccessToken();
    }

    const message = sanitizeErrorMessage(
      data?.message || (response.ok ? undefined : `Image upload failed (${response.status})`),
      response.status,
    );
    throw new ApiError(message, {
      status: response.status,
      data: pickSafeErrorData(data),
    });
  }

  return data;
}
