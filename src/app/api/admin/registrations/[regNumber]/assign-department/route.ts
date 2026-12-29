import { requireAdminSession } from "@/lib/admin-route";
import { departmentAssignmentSchema } from "@/lib/admin-schemas";
import { departmentLabel, getAdminRegistrationDetail } from "@/lib/admin-service";
import { errorResponse, invalidJsonResponse, jsonError, jsonOk, readJsonBody } from "@/lib/api";
import type { AdminRegistrationDetailResponse } from "@/lib/api-types";
import { actorFromSession, writeAuditLog } from "@/lib/audit";
import { Registration } from "@/lib/models";
import { normalizeRegistrationNumber } from "@/lib/registration-cookie";
import { fieldErrorsFromZod } from "@/lib/schemas";

/**
 * Assign the department (`Department Assigned`) before a final decision.
 * Allowed while the registration is `AWAITING_PAYMENT` or `PAYMENT_SUBMITTED`;
 * the approval action can also set it in the same step.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ regNumber: string }> },
) {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) return auth.response;

    const body = await readJsonBody(request);
    if (!body.ok) return invalidJsonResponse(body);

    const parsed = departmentAssignmentSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonError(400, "INVALID_BODY", {
        fieldErrors: fieldErrorsFromZod(parsed.error),
      });
    }

    const { regNumber } = await params;
    const normalized = normalizeRegistrationNumber(regNumber);
    const departmentAssigned = parsed.data.departmentAssigned;

    const updated = await Registration.findOneAndUpdate(
      {
        regNumber: normalized,
        status: { $in: ["AWAITING_PAYMENT", "PAYMENT_SUBMITTED"] },
      },
      { $set: { departmentAssigned } },
      { returnDocument: "after" },
    );

    if (!updated) {
      const current = await Registration.findOne({ regNumber: normalized })
        .select("status")
        .lean();
      if (!current) return jsonError(404, "NOT_FOUND");
      return jsonError(409, "INVALID_STATUS", { status: current.status });
    }

    await writeAuditLog({
      actor: actorFromSession(auth.session),
      action: "department_assigned",
      entityType: "registration",
      entityId: normalized,
      summary: `Department assigned for ${normalized}: ${departmentLabel(departmentAssigned)}`,
      metadata: { departmentAssigned },
      request,
    });

    const registration = await getAdminRegistrationDetail(normalized);
    if (!registration) return jsonError(404, "NOT_FOUND");
    return jsonOk({ registration } satisfies Omit<AdminRegistrationDetailResponse, "ok">);
  } catch (error) {
    return errorResponse(error, "api:admin:assign-department");
  }
}
