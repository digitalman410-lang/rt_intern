import type { NextResponse } from "next/server";

import { getAdminSession, type AdminSessionContext } from "./admin-auth";
import { jsonError } from "./api";

/**
 * Guard for every `/api/admin/*` route handler (except login/logout/session):
 * resolves the server-side admin session or returns a ready 401 response.
 */
export type AdminGuardResult =
  | { ok: true; session: AdminSessionContext }
  | { ok: false; response: NextResponse };

export async function requireAdminSession(): Promise<AdminGuardResult> {
  const session = await getAdminSession();
  if (!session) {
    return { ok: false, response: jsonError(401, "UNAUTHORIZED") };
  }
  return { ok: true, session };
}
