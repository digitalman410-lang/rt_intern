import { requireAdminSession } from "@/lib/admin-route";
import { getAdminNotifications } from "@/lib/admin-service";
import { errorResponse, jsonOk } from "@/lib/api";
import type { AdminNotificationsResponse } from "@/lib/api-types";

/**
 * Recent registration/payment events for on-site admin notifications
 * (`GET /api/admin/notifications`). Admin session required.
 */
export async function GET() {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) return auth.response;

    const events = await getAdminNotifications();
    return jsonOk({ events } satisfies Omit<AdminNotificationsResponse, "ok">);
  } catch (error) {
    return errorResponse(error, "api:admin:notifications");
  }
}
