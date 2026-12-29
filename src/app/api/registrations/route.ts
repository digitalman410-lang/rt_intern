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
import { sendEmail } from "@/lib/email";
import { getServerEnv } from "@/lib/env";
import { Draft } from "@/lib/models";
import { absoluteAppUrl, publicEnv } from "@/lib/public-env";
import { consumeRateLimit } from "@/lib/rate-limit";
import { setRegistrationCookie } from "@/lib/registration-cookie";
import {
  createRegistrationFromData,
  toRegistrationSnapshot,
} from "@/lib/registration-service";
import { fieldErrorsFromZod, parseSubmission } from "@/lib/schemas";
import { sendSms } from "@/lib/sms";
import { registrationReceivedMessage } from "@/lib/sms-templates";

const MIN_DRAFT_TOKEN_LENGTH = 16;

/**
 * Use an absolute link in messages when NEXT_PUBLIC_APP_URL points to a real
 * public origin; keep the relative path for localhost/development so SMS and
 * email never advertise an unreachable local address.
 */
function publicLink(path: string): string {
  const url = absoluteAppUrl(path);
  if (!url) return path;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
      return path;
    }
  } catch {
    return path;
  }
  return url;
}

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

    // New registrations always continue to the payment proof page.
    const paymentPath = `/payment?reg=${encodeURIComponent(doc.regNumber)}`;
    const nextPath = paymentPath;

    // Every new applicant receives a registration/awaiting-payment message by
    // SMS and email after the response. Both are best-effort and never block
    // or fail submission.
    const regNumberValue = doc.regNumber;
    const phone = parsed.data.phone;
    const email = parsed.data.email;
    const fullName = parsed.data.fullName;
    const registrationId = doc._id;
    const feeRwf = doc.feeRwf;
    const message = registrationReceivedMessage({
      regNumber: regNumberValue,
      feeRwf,
      fullName,
      momoCode: publicEnv.momoCode,
      momoName: publicEnv.momoName,
      paymentUrl: publicLink(paymentPath),
      statusUrl: publicLink(`/status?reg=${encodeURIComponent(regNumberValue)}`),
    });
    after(async () => {
      await Promise.all([
        sendSms({
          to: phone,
          body: message.body,
          template: message.template,
          dedupeKey: `event:registration_received:${regNumberValue}`,
          registrationId,
        }),
        sendEmail({
          to: email,
          subject: message.subject,
          text: message.text,
          html: message.html,
          template: message.template,
          dedupeKey: `event:registration_received:${regNumberValue}`,
          registrationId,
        }),
      ]);
    });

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
