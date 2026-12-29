import { getAdminSession } from "@/lib/admin-auth";
import { errorResponse, jsonError, jsonOk } from "@/lib/api";
import type { AdminSessionResponse } from "@/lib/api-types";

/** Current admin session (`GET /api/admin/auth/session`); 401 when signed out. */
export async function GET() {
  try {
    const session = await getAdminSession();
    if (!session) return jsonError(401, "UNAUTHORIZED");

    return jsonOk({
      admin: { name: session.name, email: session.email },
    } satisfies Omit<AdminSessionResponse, "ok">);
  } catch (error) {
    return errorResponse(error, "api:admin:session");
  }
}
