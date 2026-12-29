import {
  clearAdminSessionCookie,
  deleteAdminSessionByTokenHash,
  getAdminSession,
} from "@/lib/admin-auth";
import { errorResponse, jsonOk, readJsonBody } from "@/lib/api";
import { writeAuditLog } from "@/lib/audit";

/**
 * Admin sign-out (`POST /api/admin/auth/logout`). Deletes the server-side
 * session and always clears the cookie, even if the session already expired.
 */
export async function POST(request: Request) {
  try {
    // Drain the body if one was sent (keeps proxies happy); it is not required.
    await readJsonBody(request).catch(() => ({ ok: false as const }));

    let session = null;
    try {
      session = await getAdminSession();
    } catch (error) {
      console.error(
        "[api:admin:logout] Could not load session:",
        error instanceof Error ? error.message : error,
      );
    }

    if (session) {
      try {
        await deleteAdminSessionByTokenHash(session.tokenHash);
        await writeAuditLog({
          actor: { adminId: session.adminId, name: session.name, email: session.email },
          action: "logout",
          entityType: "admin",
          entityId: session.adminId,
          summary: `${session.name} signed out`,
          request,
        });
      } catch (error) {
        console.error(
          "[api:admin:logout] Could not delete session:",
          error instanceof Error ? error.message : error,
        );
      }
    }

    const response = jsonOk({});
    clearAdminSessionCookie(response);
    return response;
  } catch (error) {
    return errorResponse(error, "api:admin:logout");
  }
}
