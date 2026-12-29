import { requireAdminSession } from "@/lib/admin-route";
import { getAdminStats } from "@/lib/admin-service";
import { errorResponse, jsonOk } from "@/lib/api";
import type { AdminStatsResponse } from "@/lib/api-types";

/** Dashboard counts (`GET /api/admin/stats`). Admin session required. */
export async function GET() {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) return auth.response;

    const stats = await getAdminStats();
    return jsonOk({ stats } satisfies Omit<AdminStatsResponse, "ok">);
  } catch (error) {
    return errorResponse(error, "api:admin:stats");
  }
}
