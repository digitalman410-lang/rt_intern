import { NextResponse } from "next/server";

import { requireAdminSession } from "@/lib/admin-route";
import { departmentLabel } from "@/lib/admin-service";
import { NO_STORE_HEADERS, errorResponse, jsonError } from "@/lib/api";
import type { AdminSmsActionResponse } from "@/lib/api-types";
import { actorFromSession, writeAuditLog } from "@/lib/audit";
import { randomToken } from "@/lib/crypto";
import { Registration } from "@/lib/models";
import { normalizeRegistrationNumber } from "@/lib/registration-cookie";
import { sendSms } from "@/lib/sms";
import { smsForRegistrationStatus } from "@/lib/sms-templates";

/**
 * Admin "Resend SMS": sends the status-appropriate message to the applicant.
 * Unlike automatic event messages, every resend uses a unique dedupe key so
 * the admin can deliberately send again. An SMS provider failure is reported
 * in the response but never fails the admin action.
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

    const reg = await Registration.findOne({ regNumber: normalized }).lean();
    if (!reg) return jsonError(404, "NOT_FOUND");

    const template = smsForRegistrationStatus({
      regNumber: reg.regNumber,
      status: reg.status,
      feeRwf: reg.feeRwf,
      paymentVerified: Boolean(reg.paymentVerified),
      rejectionReason: reg.rejectionReason ?? reg.payment?.rejectionReason,
      departmentAssignedName: departmentLabel(reg.departmentAssigned),
    });

    const outcome = await sendSms({
      to: reg.form.phone,
      body: template.body,
      template: template.template,
      dedupeKey: `resend:${reg.regNumber}:${randomToken(8)}`,
      registrationId: reg._id,
    });

    const status = outcome.status;
    await writeAuditLog({
      actor: actorFromSession(auth.session),
      action: "sms_resent",
      entityType: "registration",
      entityId: reg.regNumber,
      summary: `SMS "${template.template}" resent for ${reg.regNumber} (${status})`,
      metadata: {
        template: template.template,
        status,
        provider: outcome.provider,
        ...(status === "FAILED" ? { error: outcome.error } : {}),
      },
      request,
    });

    return NextResponse.json(
      {
        ok: true,
        sms: {
          status,
          provider: outcome.provider,
          template: template.template,
          ...(status === "FAILED" ? { error: outcome.error } : {}),
        },
      } satisfies AdminSmsActionResponse,
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    return errorResponse(error, "api:admin:resend-sms");
  }
}
