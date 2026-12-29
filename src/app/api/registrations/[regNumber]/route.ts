import { NextResponse } from "next/server";

import { NO_STORE_HEADERS, errorResponse, jsonError } from "@/lib/api";
import type { RegistrationResponse } from "@/lib/api-types";
import { connectDB } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import {
  normalizeRegistrationNumber,
  readRegistrationCookieRegNumber,
} from "@/lib/registration-cookie";
import {
  findRegistrationByNumber,
  toRegistrationSnapshot,
} from "@/lib/registration-service";

/**
 * Owner-only registration snapshot. Access requires the signed `hsw_reg`
 * cookie issued after submitting or after a registration number + phone lookup.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ regNumber: string }> },
) {
  try {
    getServerEnv();
    const { regNumber } = await params;
    const normalized = normalizeRegistrationNumber(regNumber);
    const access = await readRegistrationCookieRegNumber();
    if (!access || access !== normalized) {
      return jsonError(401, "UNAUTHORIZED");
    }

    await connectDB();
    const doc = await findRegistrationByNumber(normalized);
    if (!doc) return jsonError(404, "NOT_FOUND");

    return NextResponse.json(
      { ok: true, registration: toRegistrationSnapshot(doc) } satisfies RegistrationResponse,
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    return errorResponse(error, "api:registrations:get");
  }
}
