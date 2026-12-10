export type AdminAccess =
  | { ok: true; mode: "demo" | "token" }
  | { ok: false; status: 401 | 503; error: string };

/** Whether the public demo intentionally leaves /admin open. */
export function isDemoMode(): boolean {
  const value = process.env.DEMO_MODE?.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}

export function adminTokenConfigured(): boolean {
  return Boolean(process.env.ADMIN_TOKEN?.trim());
}

export function extractAdminToken(
  headers: Headers,
  queryToken?: string | null,
): string | null {
  const bearer = headers.get("authorization");
  if (bearer?.toLowerCase().startsWith("bearer ")) {
    return bearer.slice(7).trim() || null;
  }
  const header = headers.get("x-admin-token");
  if (header?.trim()) return header.trim();
  if (queryToken?.trim()) return queryToken.trim();
  return null;
}

/**
 * Demo mode → open. ADMIN_TOKEN → require bearer/header/query.
 * Production with neither → refuse (503) so forks do not ship an open inbox by accident.
 */
export function checkAdminAccess(
  headers: Headers,
  queryToken?: string | null,
): AdminAccess {
  if (isDemoMode()) {
    return { ok: true, mode: "demo" };
  }

  const expected = process.env.ADMIN_TOKEN?.trim();
  if (expected) {
    const provided = extractAdminToken(headers, queryToken);
    if (provided && provided === expected) {
      return { ok: true, mode: "token" };
    }
    return { ok: false, status: 401, error: "Admin authentication required" };
  }

  if (process.env.NODE_ENV === "production") {
    return {
      ok: false,
      status: 503,
      error: "Set ADMIN_TOKEN or DEMO_MODE=1 before exposing /admin",
    };
  }

  // Local development without either: allow, but call sites may show a banner.
  return { ok: true, mode: "demo" };
}

export const ADMIN_SECURITY_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};
