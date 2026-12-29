import { requireAdminSession } from "@/lib/admin-route";
import { listAdminRegistrations, parseAdminListQuery } from "@/lib/admin-service";
import { errorResponse, jsonOk } from "@/lib/api";
import type { AdminRegistrationListResponse } from "@/lib/api-types";

/**
 * Admin registration list (`GET /api/admin/registrations`).
 * Query params: q, status, payment, department, page, pageSize, sort.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) return auth.response;

    const url = new URL(request.url);
    const query = parseAdminListQuery(url.searchParams);
    const result = await listAdminRegistrations(query);
    const { ok: _ok, ...body } = result;
    void _ok;
    return jsonOk(body satisfies Omit<AdminRegistrationListResponse, "ok">);
  } catch (error) {
    return errorResponse(error, "api:admin:registrations");
  }
}
