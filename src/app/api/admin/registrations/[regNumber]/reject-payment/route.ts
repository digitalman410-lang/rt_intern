import { Types } from "mongoose";
import { after } from "next/server";

import { requireAdminSession } from "@/lib/admin-route";
import { paymentRejectionSchema } from "@/lib/admin-schemas";
import { getAdminRegistrationDetail } from "@/lib/admin-service";
import {
  errorResponse,
  invalidJsonResponse,
  jsonError,
  jsonOk,
  readJsonBody,
} from "@/lib/api";
import type { AdminRegistrationDetailResponse } from "@/lib/api-types";
import { actorFromSession, writeAuditLog } from "@/lib/audit";
import { Registration } from "@/lib/models";
import { normalizeRegistrationNumber } from "@/lib/registration-cookie";
import { fieldErrorsFromZod } from "@/lib/schemas";
import { sendSms } from "@/lib/sms";
import { proofRejectedSms } from "@/lib/sms-templates";

/**
 * Reject a submitted payment proof with a reason. The registration returns to
 * `AWAITING_PAYMENT` so the applicant can submit a new transaction ID + proof.
 * The applicant receives an SMS after the response is sent (never blocking).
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

    const parsed = paymentRejectionSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonError(400, "INVALID_BODY", {
        fieldErrors: fieldErrorsFromZod(parsed.error),
      });
    }

    const { regNumber } = await params;
    const normalized = normalizeRegistrationNumber(regNumber);
    const reason = parsed.data.reason;
    const now = new Date();
    const adminObjectId = new Types.ObjectId(auth.session.adminId);

    const updated = await Registration.findOneAndUpdate(
      { regNumber: normalized, status: "PAYMENT_SUBMITTED" },
      {
        $set: {
          status: "AWAITING_PAYMENT",
          paymentVerified: false,
          "payment.rejectionReason": reason,
          "payment.rejectedAt": now,
          "payment.rejectedBy": adminObjectId,
        },
        $unset: {
          "payment.verifiedAt": "",
          "payment.verifiedBy": "",
        },
        $push: {
          statusHistory: {
            status: "AWAITING_PAYMENT",
            at: now,
            by: adminObjectId,
            byName: auth.session.name,
            reason,
          },
        },
      },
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
      action: "payment_rejected",
      entityType: "registration",
      entityId: normalized,
      summary: `Payment proof rejected for ${normalized}`,
      metadata: {
        reason,
        transactionId: updated.payment?.transactionId ?? null,
        submissions: updated.payment?.submissions ?? 0,
      },
      request,
    });

    const regNumberValue = updated.regNumber;
    const phone = updated.form.phone;
    const submissions = updated.payment?.submissions ?? 0;
    const registrationId = updated._id;
    after(async () => {
      const template = proofRejectedSms({ regNumber: regNumberValue, reason });
      await sendSms({
        to: phone,
        body: template.body,
        template: template.template,
        dedupeKey: `event:proof_rejected:${regNumberValue}:${submissions}`,
        registrationId,
      });
    });

    const registration = await getAdminRegistrationDetail(normalized);
    if (!registration) return jsonError(404, "NOT_FOUND");
    return jsonOk({ registration } satisfies Omit<AdminRegistrationDetailResponse, "ok">);
  } catch (error) {
    return errorResponse(error, "api:admin:reject-payment");
  }
}
