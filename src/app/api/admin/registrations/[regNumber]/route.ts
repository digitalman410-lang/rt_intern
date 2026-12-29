import { requireAdminSession } from "@/lib/admin-route";
import { getAdminRegistrationDetail } from "@/lib/admin-service";
import { errorResponse, jsonError, jsonOk } from "@/lib/api";
import type { AdminRegistrationDetailResponse } from "@/lib/api-types";
import {
  isValidRegistrationNumber,
  normalizeRegistrationNumber,
} from "@/lib/registration-cookie";

/** Full registration detail for admins, including payment proof info + audit trail. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ regNumber: string }> },
) {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) return auth.response;

    const { regNumber } = await params;
    const normalized = normalizeRegistrationNumber(regNumber);
    if (!isValidRegistrationNumber(normalized)) {
      return jsonError(404, "NOT_FOUND");
    }

    const registration = await getAdminRegistrationDetail(normalized);
    if (!registration) return jsonError(404, "NOT_FOUND");

    return jsonOk({ registration } satisfies Omit<AdminRegistrationDetailResponse, "ok">);
  } catch (error) {
    return errorResponse(error, "api:admin:registration:detail");
  }
}
