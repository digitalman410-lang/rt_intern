import { NextResponse } from "next/server";

import { errorResponse, jsonError } from "@/lib/api";
import { connectDB } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import {
  normalizeRegistrationNumber,
  readRegistrationCookieRegNumber,
} from "@/lib/registration-cookie";
import { findRegistrationByNumber } from "@/lib/registration-service";
import { generateRegistrationSlip } from "@/lib/slip";

/**
 * PDF registration slip (owner only). Generated on demand with the owner's
 * logo, registration number, submitted details, payment status and decision.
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

    const pdf = await generateRegistrationSlip(doc);
    return new NextResponse(Buffer.from(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${normalized}-slip.pdf"`,
        "Content-Length": String(pdf.byteLength),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error, "api:registrations:slip");
  }
}
