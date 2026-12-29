import { Types } from "mongoose";

import { requireAdminSession } from "@/lib/admin-route";
import { getAdminRegistrationDetail } from "@/lib/admin-service";
import { errorResponse, jsonError, jsonOk } from "@/lib/api";
import type {
  AdminMutationErrorBody,
  AdminRegistrationDetailResponse,
} from "@/lib/api-types";
import { actorFromSession, writeAuditLog } from "@/lib/audit";
import { Registration } from "@/lib/models";
import { normalizeRegistrationNumber } from "@/lib/registration-cookie";

/**
 * Verify the submitted payment proof (`PAYMENT_SUBMITTED` only). Payment
 * verification is recorded separately from the final approve/reject decision;
 * the admin must verify the payment before approving the registration.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ regNumber: string }> },
) {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) return auth.response;

    const { regNumber } = await params;
    const normalized = normalizeRegistrationNumber(regNumber);
    const now = new Date();
    const adminObjectId = new Types.ObjectId(auth.session.adminId);

    const updated = await Registration.findOneAndUpdate(
      {
        regNumber: normalized,
        status: "PAYMENT_SUBMITTED",
        paymentVerified: { $ne: true },
      },
      {
        $set: {
          paymentVerified: true,
          "payment.verifiedAt": now,
          "payment.verifiedBy": adminObjectId,
        },
      },
      { returnDocument: "after" },
    );

    if (!updated) {
      const current = await Registration.findOne({ regNumber: normalized })
        .select("status paymentVerified")
        .lean();
      if (!current) return jsonError(404, "NOT_FOUND");
      if (current.status !== "PAYMENT_SUBMITTED") {
        return jsonError(409, "INVALID_STATUS", {
          status: current.status,
        } satisfies Partial<AdminMutationErrorBody>);
      }
      return jsonError(409, "ALREADY_VERIFIED");
    }

    await writeAuditLog({
      actor: actorFromSession(auth.session),
      action: "payment_verified",
      entityType: "registration",
      entityId: normalized,
      summary: `Payment verified for ${normalized}`,
      metadata: {
        transactionId: updated.payment?.transactionId ?? null,
        submissions: updated.payment?.submissions ?? 0,
      },
      request,
    });

    const registration = await getAdminRegistrationDetail(normalized);
    if (!registration) return jsonError(404, "NOT_FOUND");
    return jsonOk({ registration } satisfies Omit<AdminRegistrationDetailResponse, "ok">);
  } catch (error) {
    return errorResponse(error, "api:admin:verify-payment");
  }
}
