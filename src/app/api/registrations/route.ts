import { cookies } from "next/headers";
import { NextResponse, after } from "next/server";

import {
  errorResponse,
  getClientIp,
  invalidJsonResponse,
  jsonError,
  NO_STORE_HEADERS,
  readJsonBody,
} from "@/lib/api";
import type { RegistrationSubmitResponse } from "@/lib/api-types";
import {
  DRAFT_COOKIE,
  SUBMIT_IP_LIMIT,
  SUBMIT_IP_WINDOW_MS,
} from "@/lib/constants";
import { sha256Hex } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { clearDraftCookie } from "@/lib/draft-cookie";
import { getServerEnv } from "@/lib/env";
import { Draft } from "@/lib/models";
import { consumeRateLimit } from "@/lib/rate-limit";
import { setRegistrationCookie } from "@/lib/registration-cookie";
import {
  createRegistrationFromData,
  toRegistrationSnapshot,
} from "@/lib/registration-service";
import { fieldErrorsFromZod, parseSubmission } from "@/lib/schemas";
import { sendSms } from "@/lib/sms";
import { savedPayLaterSms } from "@/lib/sms-templates";

const MIN_DRAFT_TOKEN_LENGTH = 16;

/**
 * Final registration submission.
 * - The full form is validated server-side with the shared Zod schema.
 * - The server decides the fee (31,000 RWF), registration number
 *   (`HSW-2027-0001` via the atomic counter) and initial status
 *   (`AWAITING_PAYMENT`); client-supplied fee/status/regNumber are ignored.
 * - The device's draft is deleted and `hsw_draft` cleared; a signed `hsw_reg`
 *   cookie grants the browser access to its payment/status/slip routes.
 */
export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    if (!body.ok) return invalidJsonResponse(body);

    const parsed = parseSubmission(body.data);
    if (!parsed.success) {
      return jsonError(400, "INVALID_BODY", {
        fieldErrors: fieldErrorsFromZod(parsed.error),
      });
    }

    getServerEnv();
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(
      `register:submit:ip:${ip}`,
      SUBMIT_IP_LIMIT,
      SUBMIT_IP_WINDOW_MS,
    );
    if (!limit.allowed) {
      return jsonError(429, "RATE_LIMITED", {
        retryAfterSeconds: limit.retryAfterSeconds,
      });
    }

    await connectDB();
    const doc = await createRegistrationFromData(parsed.data);
    const snapshot = toRegistrationSnapshot(doc);

    // Submission completed: remove the device's draft (best effort).
    const cookieStore = await cookies();
    const draftToken = cookieStore.get(DRAFT_COOKIE)?.value;
    if (typeof draftToken === "string" && draftToken.length >= MIN_DRAFT_TOKEN_LENGTH) {
      try {
        await Draft.deleteOne({ tokenHashes: sha256Hex(draftToken) });
      } catch (error) {
        console.error(
          "[registrations] Could not delete draft after submit:",
          error instanceof Error ? error.message : error,
        );
      }
    }

    const nextPath =
      parsed.data.paymentChoice === "PAY_NOW"
        ? `/payment?reg=${encodeURIComponent(doc.regNumber)}`
        : `/status?reg=${encodeURIComponent(doc.regNumber)}`;

    // "Pay later" applicants receive a confirmation SMS after the response.
    // SMS is best-effort and never blocks or fails the submission.
    if (parsed.data.paymentChoice === "PAY_LATER") {
      const regNumberValue = doc.regNumber;
      const phone = parsed.data.phone;
      const registrationId = doc._id;
      const feeRwf = doc.feeRwf;
      after(async () => {
        const template = savedPayLaterSms({ regNumber: regNumberValue, feeRwf });
        await sendSms({
          to: phone,
          body: template.body,
          template: template.template,
          dedupeKey: `event:saved_pay_later:${regNumberValue}`,
          registrationId,
        });
      });
    }

    const response = NextResponse.json(
      {
        ok: true,
        registration: snapshot,
        nextPath,
      } satisfies RegistrationSubmitResponse,
      { status: 201, headers: NO_STORE_HEADERS },
    );
    setRegistrationCookie(response, doc.regNumber);
    clearDraftCookie(response);
    return response;
  } catch (error) {
    return errorResponse(error, "api:registrations:post");
  }
}
