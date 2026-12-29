import { Types } from "mongoose";
import { after } from "next/server";

import { requireAdminSession } from "@/lib/admin-route";
import { rejectRegistrationSchema } from "@/lib/admin-schemas";
import { getAdminRegistrationDetail } from "@/lib/admin-service";
import { errorResponse, invalidJsonResponse, jsonError, jsonOk, readJsonBody } from "@/lib/api";
import type { AdminRegistrationDetailResponse } from "@/lib/api-types";
import { actorFromSession, writeAuditLog } from "@/lib/audit";
import { Registration } from "@/lib/models";
import { normalizeRegistrationNumber } from "@/lib/registration-cookie";
import { fieldErrorsFromZod } from "@/lib/schemas";
import { sendSms } from "@/lib/sms";
import { registrationRejectedSms } from "@/lib/sms-templates";

/**
 * Reject an application (from `AWAITING_PAYMENT` or `PAYMENT_SUBMITTED`).
 * Records the reason, RTGroup representative and typed signature, logs the
 * status history + audit trail, and sends an SMS after responding.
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

    const parsed = rejectRegistrationSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonError(400, "INVALID_BODY", {
        fieldErrors: fieldErrorsFromZod(parsed.error),
      });
    }

    const { regNumber } = await params;
    const normalized = normalizeRegistrationNumber(regNumber);
    const { reason, representative, signature } = parsed.data;
    const now = new Date();
    const adminObjectId = new Types.ObjectId(auth.session.adminId);

    const updated = await Registration.findOneAndUpdate(
      {
        regNumber: normalized,
        status: { $in: ["AWAITING_PAYMENT", "PAYMENT_SUBMITTED"] },
      },
      {
        $set: {
          status: "REJECTED",
          representative,
          adminSignature: signature,
          rejectedAt: now,
          rejectionReason: reason,
        },
        $push: {
          statusHistory: {
            status: "REJECTED",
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
      action: "registration_rejected",
      entityType: "registration",
      entityId: normalized,
      summary: `Registration ${normalized} rejected`,
      metadata: { reason, representative },
      request,
    });

    const regNumberValue = updated.regNumber;
    const phone = updated.form.phone;
    const registrationId = updated._id;
    after(async () => {
      const template = registrationRejectedSms({ regNumber: regNumberValue, reason });
      await sendSms({
        to: phone,
        body: template.body,
        template: template.template,
        dedupeKey: `event:rejected:${regNumberValue}`,
        registrationId,
      });
    });

    const registration = await getAdminRegistrationDetail(normalized);
    if (!registration) return jsonError(404, "NOT_FOUND");
    return jsonOk({ registration } satisfies Omit<AdminRegistrationDetailResponse, "ok">);
  } catch (error) {
    return errorResponse(error, "api:admin:reject");
  }
}
