import {
  errorResponse,
  getClientIp,
  invalidJsonResponse,
  jsonError,
  jsonOk,
  readJsonBody,
} from "@/lib/api";
import {
  RESUME_CODE_MAX_SENDS_PER_HOUR,
  RESUME_CODE_RESEND_COOLDOWN_SECONDS,
  RESUME_CODE_TTL_MINUTES,
  RESUME_IP_REQUEST_LIMIT,
  RESUME_IP_REQUEST_WINDOW_MS,
} from "@/lib/constants";
import { hmacHex, randomNumericCode } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { maskPhone, phoneLookupValues } from "@/lib/draft-service";
import { getServerEnv } from "@/lib/env";
import { Draft } from "@/lib/models";
import { normalizePhone } from "@/lib/phone";
import { consumeRateLimit } from "@/lib/rate-limit";
import { fieldErrorsFromZod, resumeRequestSchema } from "@/lib/schemas";
import { sendSms } from "@/lib/sms";
import { resumeCodeSms } from "@/lib/sms-templates";

/**
 * Request a 6-digit SMS code to resume the newest draft saved for a phone
 * number on another device. The code is stored only as an HMAC-SHA256 hash,
 * expires after 10 minutes, and resets the failed-attempt counter.
 *
 * Protections: per-IP limit, 60 s resend cooldown per draft, max 5 sends per
 * hour per draft, max 5 verification attempts per code.
 */
export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    if (!body.ok) return invalidJsonResponse(body);

    const parsed = resumeRequestSchema.safeParse(body.data);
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

    const env = getServerEnv();
    const ip = getClientIp(request);
    const ipLimit = await consumeRateLimit(
      `resume:req:ip:${ip}`,
      RESUME_IP_REQUEST_LIMIT,
      RESUME_IP_REQUEST_WINDOW_MS,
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
      return jsonError(404, "NOT_FOUND");
    }

    const resume = draft.resume ?? { attempts: 0, sendsInWindow: 0 };

    if (resume.lastSentAt) {
      const elapsedMs = now.getTime() - resume.lastSentAt.getTime();
      const cooldownMs = RESUME_CODE_RESEND_COOLDOWN_SECONDS * 1000;
      if (elapsedMs < cooldownMs) {
        return jsonError(429, "COOLDOWN", {
          retryAfterSeconds: Math.max(1, Math.ceil((cooldownMs - elapsedMs) / 1000)),
        });
      }
    }

    const hourMs = 60 * 60 * 1000;
    const sendsInWindow = resume.sendsInWindow ?? 0;
    const windowIsFresh =
      !resume.windowStartedAt ||
      now.getTime() - resume.windowStartedAt.getTime() >= hourMs;
    const windowStartedAt = windowIsFresh ? now : resume.windowStartedAt!;
    const sendsUsedInWindow = windowIsFresh ? 0 : sendsInWindow;
    if (sendsUsedInWindow >= RESUME_CODE_MAX_SENDS_PER_HOUR) {
      return jsonError(429, "HOURLY_LIMIT", {
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((windowStartedAt.getTime() + hourMs - now.getTime()) / 1000),
        ),
      });
    }

    const code = randomNumericCode(6);
    const codeHash = hmacHex(env.SESSION_SECRET, `${draft._id.toString()}:${code}`);
    const codeExpiresAt = new Date(
      now.getTime() + RESUME_CODE_TTL_MINUTES * 60 * 1000,
    );
    const cooldownCutoff = new Date(
      now.getTime() - RESUME_CODE_RESEND_COOLDOWN_SECONDS * 1000,
    );

    // Atomic guard: a concurrent request inside the cooldown window loses.
    const updated = await Draft.findOneAndUpdate(
      {
        _id: draft._id,
        expiresAt: { $gt: now },
        $or: [
          { "resume.lastSentAt": { $exists: false } },
          { "resume.lastSentAt": { $lte: cooldownCutoff } },
        ],
      },
      {
        $set: {
          "resume.codeHash": codeHash,
          "resume.codeExpiresAt": codeExpiresAt,
          "resume.attempts": 0,
          "resume.lastSentAt": now,
          "resume.windowStartedAt": windowStartedAt,
          "resume.sendsInWindow": sendsUsedInWindow + 1,
        },
      },
      { returnDocument: "after" },
    );

    if (!updated) {
      return jsonError(429, "COOLDOWN", {
        retryAfterSeconds: RESUME_CODE_RESEND_COOLDOWN_SECONDS,
      });
    }

    const sms = resumeCodeSms(code);
    const outcome = await sendSms({
      to: phone,
      body: sms.body,
      template: sms.template,
      draftId: draft._id,
    });

    if (outcome.status === "FAILED" || outcome.status === "SKIPPED") {
      // Roll back the code and send counters so the student can retry right
      // away instead of waiting for the 60 s cooldown.
      const rollbackSet: Record<string, unknown> = {
        "resume.attempts": 0,
        "resume.sendsInWindow": sendsInWindow,
      };
      const rollbackUnset: Record<string, string> = {
        "resume.codeHash": "",
        "resume.codeExpiresAt": "",
      };
      if (resume.lastSentAt) rollbackSet["resume.lastSentAt"] = resume.lastSentAt;
      else rollbackUnset["resume.lastSentAt"] = "";
      if (resume.windowStartedAt) {
        rollbackSet["resume.windowStartedAt"] = resume.windowStartedAt;
      } else {
        rollbackUnset["resume.windowStartedAt"] = "";
      }
      await Draft.updateOne(
        { _id: draft._id, "resume.codeHash": codeHash },
        { $set: rollbackSet, $unset: rollbackUnset },
      ).catch(() => {});
      return jsonError(502, "SMS_FAILED");
    }

    return jsonOk({
      maskedPhone: maskPhone(phone),
      expiresInMinutes: RESUME_CODE_TTL_MINUTES,
      cooldownSeconds: RESUME_CODE_RESEND_COOLDOWN_SECONDS,
      remainingSends: Math.max(
        0,
        RESUME_CODE_MAX_SENDS_PER_HOUR - (sendsUsedInWindow + 1),
      ),
    });
  } catch (error) {
    return errorResponse(error, "api:draft:resume:request");
  }
}
