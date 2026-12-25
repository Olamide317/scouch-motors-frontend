const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/;
const REFERENCE_PATTERN = /^[A-Za-z0-9.=-]{1,100}$/;
const SAFE_HASH_PATTERN = /^#[A-Za-z0-9_-]{1,100}$/;
const SAFE_QUERY_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,40}$/;
const SAFE_QUERY_VALUE_PATTERN = /^[A-Za-z0-9._=-]{1,100}$/;
function hasControlChar(value) {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

const EXACT_ADMIN_ROUTES = new Set([
  "/admin",
  "/admin/enquiries",
  "/admin/bookings",
  "/admin/reconciliation",
  "/admin/payment-reconciliation",
  "/admin/vehicles",
  "/admin/vehicles/new",
]);

const RECONCILIATION_ROUTES = new Set([
  "/admin/reconciliation",
  "/admin/payment-reconciliation",
]);

const PARAM_ADMIN_ROUTE_PATTERN =
  /^\/admin\/vehicles\/[a-fA-F0-9]{24}\/(?:edit|manage)$/;

function normalizePathname(pathname) {
  if (!pathname || pathname === "/") {
    return "/";
  }

  return pathname.replace(/\/+$/, "") || "/";
}

function buildSafeSearch(pathname, searchParams) {
  const safeParams = new URLSearchParams();

  if (pathname === "/payments/test/result") {
    for (const key of ["reference", "trxref"]) {
      const value = searchParams.get(key);
      if (value && REFERENCE_PATTERN.test(value)) {
        safeParams.set(key, value);
      }
    }
  } else if (RECONCILIATION_ROUTES.has(pathname)) {
    const reference = searchParams.get("reference");
    if (reference && REFERENCE_PATTERN.test(reference)) {
      safeParams.set("reference", reference);
    }
  } else if (pathname.startsWith("/admin")) {
    for (const [key, value] of searchParams.entries()) {
      if (
        SAFE_QUERY_KEY_PATTERN.test(key) &&
        SAFE_QUERY_VALUE_PATTERN.test(value)
      ) {
        safeParams.set(key, value);
      }
    }
  }

  const serialized = safeParams.toString();
  return serialized ? `?${serialized}` : "";
}

export function sanitizeSafeRedirectPath(
  rawDestination,
  { userRole } = {},
) {
  if (typeof rawDestination !== "string") {
    return "/";
  }

  const trimmed = rawDestination.trim();

  if (
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    hasControlChar(trimmed) ||
    trimmed.includes("..")
  ) {
    return "/";
  }

  let parsed;
  try {
    parsed = new URL(trimmed, "https://scouch.internal");
  } catch {
    return "/";
  }

  if (
    parsed.origin !== "https://scouch.internal" ||
    !parsed.pathname.startsWith("/") ||
    parsed.pathname.startsWith("//")
  ) {
    return "/";
  }

  const pathname = normalizePathname(parsed.pathname);
  const hash = SAFE_HASH_PATTERN.test(parsed.hash) ? parsed.hash : "";

  if (
    EXACT_ADMIN_ROUTES.has(pathname) ||
    PARAM_ADMIN_ROUTE_PATTERN.test(pathname)
  ) {
    if (userRole !== "admin") {
      return "/";
    }

    const search = buildSafeSearch(pathname, parsed.searchParams);
    return `${pathname}${search}${hash}`;
  }

  if (pathname === "/my-bookings") {
    return `${pathname}${hash}`;
  }

  if (pathname === "/payments/test/result") {
    const search = buildSafeSearch(pathname, parsed.searchParams);
    return `${pathname}${search}`;
  }

  return "/";
}

export function resolvePostLoginRedirect({
  from,
  bookingDraft,
  userRole,
} = {}) {
  if (bookingDraft && OBJECT_ID_PATTERN.test(bookingDraft.vehicleId ?? "")) {
    return `/vehicles/${bookingDraft.vehicleId}/book`;
  }

  return sanitizeSafeRedirectPath(from, { userRole });
}
