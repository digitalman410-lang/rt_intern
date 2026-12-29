import { NextResponse } from "next/server";

import {
  errorResponse,
  getClientIp,
  invalidJsonResponse,
  jsonError,
  NO_STORE_HEADERS,
  readJsonBody,
} from "@/lib/api";
import type { RegistrationResponse } from "@/lib/api-types";
import {
  STATUS_LOOKUP_IP_LIMIT,
  STATUS_LOOKUP_IP_WINDOW_MS,
} from "@/lib/constants";
import { connectDB } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { normalizePhone } from "@/lib/phone";
import { consumeRateLimit } from "@/lib/rate-limit";
import {
  normalizeRegistrationNumber,
  setRegistrationCookie,
} from "@/lib/registration-cookie";
import {
  findRegistrationForLookup,
  toRegistrationSnapshot,
} from "@/lib/registration-service";
import {
  fieldErrorsFromZod,
  MSG,
  registrationLookupSchema,
} from "@/lib/schemas";

/**
 * Status / payment lookup by registration number + phone used on the form.
 * A successful lookup signs this browser in to the registration (`hsw_reg`
 * cookie) so the status page can show details, accept proof uploads and let
 * the student download the PDF slip. Wrong pairs return a generic 404.
 */
export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    if (!body.ok) return invalidJsonResponse(body);

    const parsed = registrationLookupSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonError(400, "INVALID_BODY", {
        fieldErrors: fieldErrorsFromZod(parsed.error),
      });
    }

    const phone = normalizePhone(parsed.data.phone);
    if (!phone) {
      return jsonError(400, "INVALID_BODY", {
        fieldErrors: { phone: MSG.phone },
      });
    }
    const regNumber = normalizeRegistrationNumber(parsed.data.regNumber);

    getServerEnv();
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(
      `status:lookup:ip:${ip}`,
      STATUS_LOOKUP_IP_LIMIT,
      STATUS_LOOKUP_IP_WINDOW_MS,
    );
    if (!limit.allowed) {
      return jsonError(429, "RATE_LIMITED", {
        retryAfterSeconds: limit.retryAfterSeconds,
      });
    }

    await connectDB();
    const doc = await findRegistrationForLookup(regNumber, phone);
    if (!doc) {
      return jsonError(404, "NOT_FOUND");
    }

    const response = NextResponse.json(
      { ok: true, registration: toRegistrationSnapshot(doc) } satisfies RegistrationResponse,
      { headers: NO_STORE_HEADERS },
    );
    setRegistrationCookie(response, doc.regNumber);
    return response;
  } catch (error) {
    return errorResponse(error, "api:registrations:lookup");
  }
}
