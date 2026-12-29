import { Types } from "mongoose";
import { after } from "next/server";

import { requireAdminSession } from "@/lib/admin-route";
import { approveRegistrationSchema } from "@/lib/admin-schemas";
import { departmentLabel, getAdminRegistrationDetail } from "@/lib/admin-service";
import { errorResponse, invalidJsonResponse, jsonError, jsonOk, readJsonBody } from "@/lib/api";
import type { AdminRegistrationDetailResponse } from "@/lib/api-types";
import { actorFromSession, writeAuditLog } from "@/lib/audit";
import { Registration } from "@/lib/models";
import { normalizeRegistrationNumber } from "@/lib/registration-cookie";
import { fieldErrorsFromZod } from "@/lib/schemas";
import { sendSms } from "@/lib/sms";
import { registrationApprovedSms } from "@/lib/sms-templates";

/**
 * Approve a registration. Requires status `PAYMENT_SUBMITTED` with the payment
 * already verified. Sets the admin-only fields (Department Assigned, Payment
 * Verified, Registration Status, RTGroup Representative, typed Signature) and
 * notifies the student by SMS after responding.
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

    const parsed = approveRegistrationSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonError(400, "INVALID_BODY", {
        fieldErrors: fieldErrorsFromZod(parsed.error),
      });
    }

    const { regNumber } = await params;
    const normalized = normalizeRegistrationNumber(regNumber);
    const { departmentAssigned, representative, signature } = parsed.data;
    const now = new Date();
    const adminObjectId = new Types.ObjectId(auth.session.adminId);

    const updated = await Registration.findOneAndUpdate(
      {
        regNumber: normalized,
        status: "PAYMENT_SUBMITTED",
        paymentVerified: true,
      },
      {
        $set: {
          status: "APPROVED",
          paymentVerified: true,
          departmentAssigned,
          representative,
          adminSignature: signature,
          approvedAt: now,
        },
        $unset: {
          rejectionReason: "",
          rejectedAt: "",
        },
        $push: {
          statusHistory: {
            status: "APPROVED",
            at: now,
            by: adminObjectId,
            byName: auth.session.name,
            reason: "Payment verified; registration approved",
          },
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
        return jsonError(409, "INVALID_STATUS", { status: current.status });
      }
      return jsonError(409, "PAYMENT_NOT_VERIFIED");
    }

    await writeAuditLog({
      actor: actorFromSession(auth.session),
      action: "registration_approved",
      entityType: "registration",
      entityId: normalized,
      summary: `Registration ${normalized} approved — ${departmentLabel(departmentAssigned)}`,
      metadata: { departmentAssigned, representative },
      request,
    });

    const regNumberValue = updated.regNumber;
    const phone = updated.form.phone;
    const departmentName = departmentLabel(departmentAssigned);
    const registrationId = updated._id;
    after(async () => {
      const template = registrationApprovedSms({
        regNumber: regNumberValue,
        departmentName,
      });
      await sendSms({
        to: phone,
        body: template.body,
        template: template.template,
        dedupeKey: `event:approved:${regNumberValue}`,
        registrationId,
      });
    });

    const registration = await getAdminRegistrationDetail(normalized);
    if (!registration) return jsonError(404, "NOT_FOUND");
    return jsonOk({ registration } satisfies Omit<AdminRegistrationDetailResponse, "ok">);
  } catch (error) {
    return errorResponse(error, "api:admin:approve");
  }
}
