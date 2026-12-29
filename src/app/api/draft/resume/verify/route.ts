import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  errorResponse,
  getClientIp,
  invalidJsonResponse,
  jsonError,
  NO_STORE_HEADERS,
  readJsonBody,
} from "@/lib/api";
import type { ResumeVerifyResponse } from "@/lib/api-types";
import {
  DRAFT_COOKIE,
  RESUME_CODE_MAX_ATTEMPTS,
  RESUME_IP_VERIFY_LIMIT,
  RESUME_IP_VERIFY_WINDOW_MS,
} from "@/lib/constants";
import { hmacHex, randomToken, safeEqual, sha256Hex } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { setDraftCookie } from "@/lib/draft-cookie";
import {
  linkDeviceToken,
  newDraftExpiry,
  phoneLookupValues,
  toSerializedDraft,
} from "@/lib/draft-service";
import { getServerEnv } from "@/lib/env";
import { Draft } from "@/lib/models";
import { normalizePhone } from "@/lib/phone";
import { consumeRateLimit } from "@/lib/rate-limit";
import { fieldErrorsFromZod, resumeVerifySchema } from "@/lib/schemas";

const MIN_TOKEN_LENGTH = 16;

/**
 * Verify the SMS code and attach the draft to this device.
 * - Max 5 wrong attempts per code (then the code is locked until a new one is
 *   requested, which resets the counter).
 * - Code expires after 10 minutes and is single-use.
 * - On success the draft's lifetime is extended and the device's httpOnly
 *   cookie token is linked to the draft (detaching it from any other draft).
 */
export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    if (!body.ok) return invalidJsonResponse(body);

    const parsed = resumeVerifySchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonError(400, "INVALID_BODY", {
        fieldErrors: fieldErrorsFromZod(parsed.error),
      });
    }

    const phone = normalizePhone(parsed.data.phone);
    if (!phone) {
      return jsonError(400, "INVALID_BODY", {
        fieldErrors: { phone: "Enter a valid Rwandan number" },
      });
    }
    const code = parsed.data.code;

    const env = getServerEnv();
    const ip = getClientIp(request);
    const ipLimit = await consumeRateLimit(
      `resume:verify:ip:${ip}`,
      RESUME_IP_VERIFY_LIMIT,
      RESUME_IP_VERIFY_WINDOW_MS,
    );
    if (!ipLimit.allowed) {
      return jsonError(429, "RATE_LIMITED", {
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    await connectDB();
    const now = new Date();
    const draft = await Draft.findOne({
      "data.phone": { $in: phoneLookupValues(phone) },
      expiresAt: { $gt: now },
    }).sort({ updatedAt: -1 });

    if (!draft) {
      return jsonError(400, "CODE_INVALID");
    }

    const resume = draft.resume;
    if (!resume?.codeHash || !resume.codeExpiresAt) {
      return jsonError(400, "CODE_MISSING");
    }

    const attempts = resume.attempts ?? 0;
    if (attempts >= RESUME_CODE_MAX_ATTEMPTS) {
      return jsonError(400, "CODE_LOCKED", { attemptsRemaining: 0 });
    }
    if (resume.codeExpiresAt.getTime() <= now.getTime()) {
      return jsonError(400, "CODE_EXPIRED");
    }

    const expectedHash = hmacHex(env.SESSION_SECRET, `${draft._id.toString()}:${code}`);
    if (!safeEqual(expectedHash, resume.codeHash)) {
      // Count the failed attempt only against the same pending code.
      const updated = await Draft.findOneAndUpdate(
        { _id: draft._id, "resume.codeHash": resume.codeHash },
        { $inc: { "resume.attempts": 1 } },
        { returnDocument: "after" },
      );
      const used = updated?.resume?.attempts ?? attempts + 1;
      const remaining = Math.max(0, RESUME_CODE_MAX_ATTEMPTS - used);
      if (remaining <= 0) {
        return jsonError(400, "CODE_LOCKED", { attemptsRemaining: 0 });
      }
      return jsonError(400, "CODE_INVALID", { attemptsRemaining: remaining });
    }

    // Consume the code atomically (single use) and extend the draft lifetime.
    const verified = await Draft.findOneAndUpdate(
      {
        _id: draft._id,
        "resume.codeHash": expectedHash,
        "resume.codeExpiresAt": { $gt: now },
        "resume.attempts": { $lt: RESUME_CODE_MAX_ATTEMPTS },
      },
      {
        $set: { "resume.attempts": 0, expiresAt: newDraftExpiry(now.getTime()) },
        $unset: { "resume.codeHash": "", "resume.codeExpiresAt": "" },
      },
      { returnDocument: "after" },
    );

    if (!verified) {
      // Expired or consumed by a concurrent request between the checks above.
      return jsonError(400, "CODE_INVALID");
    }

    // Attach this device to the verified draft.
    const cookieStore = await cookies();
    const existingToken = cookieStore.get(DRAFT_COOKIE)?.value;
    const hasToken =
      typeof existingToken === "string" && existingToken.length >= MIN_TOKEN_LENGTH;
    const token = hasToken ? existingToken : randomToken(32);
    await linkDeviceToken(sha256Hex(token), verified._id);

    const response = NextResponse.json(
      { ok: true, draft: toSerializedDraft(verified) } satisfies ResumeVerifyResponse,
      { headers: NO_STORE_HEADERS },
    );
    setDraftCookie(response, token);
    return response;
  } catch (error) {
    return errorResponse(error, "api:draft:resume:verify");
  }
}
