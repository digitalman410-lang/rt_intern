import { NextResponse, after } from "next/server";

import {
  NO_STORE_HEADERS,
  errorResponse,
  getClientIp,
  jsonError,
} from "@/lib/api";
import type { RegistrationResponse } from "@/lib/api-types";
import {
  PROOF_IP_LIMIT,
  PROOF_IP_WINDOW_MS,
  PROOF_MAX_BYTES,
} from "@/lib/constants";
import { connectDB } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { Registration } from "@/lib/models";
import { duplicateKeyFields, isDuplicateKeyError } from "@/lib/mongo-errors";
import { consumeRateLimit } from "@/lib/rate-limit";
import {
  deleteProofFromGridFs,
  detectProofMime,
  sanitizeProofFilename,
  uploadProofToGridFs,
} from "@/lib/proof-storage";
import {
  normalizeRegistrationNumber,
  readRegistrationCookieRegNumber,
} from "@/lib/registration-cookie";
import {
  normalizeTransactionId,
  toRegistrationSnapshot,
} from "@/lib/registration-service";
import { MSG, transactionIdSchema } from "@/lib/schemas";
import { sendSms } from "@/lib/sms";
import { proofReceivedSms } from "@/lib/sms-templates";

/**
 * Submit Mobile Money payment proof (multipart/form-data: `transactionId`, `file`).
 * - Only the owner (signed `hsw_reg` cookie) and only while the registration is
 *   `AWAITING_PAYMENT` (first submission or resubmission after a rejected proof).
 * - The file type is verified from magic bytes (JPG/PNG/PDF) and its size is
 *   limited to 2 MB; files are stored privately in GridFS bucket `proofs`.
 * - Transaction IDs are unique across registrations (partial unique index).
 * - On success the registration moves to `PAYMENT_SUBMITTED`; admin
 *   verification is still required before it can be `APPROVED`.
 */
export async function POST(
  request: Request,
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

    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > PROOF_MAX_BYTES + 512 * 1024
    ) {
      return jsonError(413, "FILE_TOO_LARGE", { maxBytes: PROOF_MAX_BYTES });
    }

    const ip = getClientIp(request);
    const limit = await consumeRateLimit(
      `proof:submit:ip:${ip}`,
      PROOF_IP_LIMIT,
      PROOF_IP_WINDOW_MS,
    );
    if (!limit.allowed) {
      return jsonError(429, "RATE_LIMITED", {
        retryAfterSeconds: limit.retryAfterSeconds,
      });
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return jsonError(400, "INVALID_FORM_DATA");
    }

    const rawTransactionId = formData.get("transactionId");
    const txParsed = transactionIdSchema.safeParse(
      typeof rawTransactionId === "string" ? rawTransactionId : "",
    );
    if (!txParsed.success) {
      return jsonError(400, "INVALID_BODY", {
        fieldErrors: {
          transactionId: txParsed.error.issues[0]?.message ?? MSG.transactionId,
        },
      });
    }
    const transactionId = normalizeTransactionId(txParsed.data);

    const fileEntry = formData.get("file");
    if (!fileEntry || typeof fileEntry === "string") {
      return jsonError(400, "PROOF_REQUIRED", {
        fieldErrors: { file: MSG.proofRequired },
      });
    }
    const file = fileEntry as File;
    if (typeof file.arrayBuffer !== "function") {
      return jsonError(400, "PROOF_REQUIRED", {
        fieldErrors: { file: MSG.proofRequired },
      });
    }
    if (file.size === 0) {
      return jsonError(400, "PROOF_EMPTY", { fieldErrors: { file: MSG.proofEmpty } });
    }
    if (file.size > PROOF_MAX_BYTES) {
      return jsonError(413, "FILE_TOO_LARGE", {
        maxBytes: PROOF_MAX_BYTES,
        fieldErrors: { file: MSG.proofTooLarge },
      });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length === 0) {
      return jsonError(400, "PROOF_EMPTY", { fieldErrors: { file: MSG.proofEmpty } });
    }
    if (buffer.length > PROOF_MAX_BYTES) {
      return jsonError(413, "FILE_TOO_LARGE", {
        maxBytes: PROOF_MAX_BYTES,
        fieldErrors: { file: MSG.proofTooLarge },
      });
    }

    const contentType = detectProofMime(buffer);
    if (!contentType) {
      return jsonError(400, "UNSUPPORTED_FILE_TYPE", {
        fieldErrors: { file: MSG.proofType },
      });
    }
    const filename = sanitizeProofFilename(file.name || "proof", contentType);

    await connectDB();
    const reg = await Registration.findOne({ regNumber: normalized });
    if (!reg) return jsonError(404, "NOT_FOUND");
    if (reg.status !== "AWAITING_PAYMENT") {
      return jsonError(409, "INVALID_STATUS", { status: reg.status });
    }

    const duplicate = await Registration.findOne({
      "payment.transactionId": transactionId,
      _id: { $ne: reg._id },
    })
      .select("_id")
      .lean();
    if (duplicate) {
      return jsonError(409, "DUPLICATE_TRANSACTION_ID", {
        fieldErrors: { transactionId: MSG.transactionIdDuplicate },
      });
    }

    const previousFileId = reg.payment?.proof?.fileId;
    const proof = await uploadProofToGridFs({
      buffer,
      registrationId: reg._id,
      regNumber: reg.regNumber,
      contentType,
      originalFilename: filename,
    });

    const now = new Date();
    let updated;
    try {
      updated = await Registration.findOneAndUpdate(
        { _id: reg._id, status: "AWAITING_PAYMENT" },
        {
          $set: {
            status: "PAYMENT_SUBMITTED",
            paymentVerified: false,
            "payment.method": "MOMO",
            "payment.transactionId": transactionId,
            "payment.proof": proof,
            "payment.submittedAt": now,
          },
          $unset: {
            "payment.rejectionReason": "",
            "payment.rejectedAt": "",
            "payment.rejectedBy": "",
          },
          $inc: { "payment.submissions": 1 },
          $push: {
            statusHistory: { status: "PAYMENT_SUBMITTED", at: now },
          },
        },
        { returnDocument: "after" },
      );
    } catch (error) {
      await deleteProofFromGridFs(proof.fileId);
      if (
        isDuplicateKeyError(error) &&
        duplicateKeyFields(error).some((field) => field.includes("transactionId"))
      ) {
        return jsonError(409, "DUPLICATE_TRANSACTION_ID", {
          fieldErrors: { transactionId: MSG.transactionIdDuplicate },
        });
      }
      throw error;
    }

    if (!updated) {
      await deleteProofFromGridFs(proof.fileId);
      const fresh = await Registration.findOne({ _id: reg._id })
        .select("status")
        .lean();
      return jsonError(409, "INVALID_STATUS", { status: fresh?.status });
    }

    if (previousFileId && String(previousFileId) !== String(proof.fileId)) {
      await deleteProofFromGridFs(previousFileId);
    }

    // Notify the applicant that the proof was received (best-effort, after
    // the response; one SMS per proof submission).
    const regNumberValue = updated.regNumber;
    const phone = updated.form.phone;
    const registrationId = updated._id;
    const submissions = updated.payment?.submissions ?? 1;
    after(async () => {
      const template = proofReceivedSms({ regNumber: regNumberValue });
      await sendSms({
        to: phone,
        body: template.body,
        template: template.template,
        dedupeKey: `event:proof_received:${regNumberValue}:${submissions}`,
        registrationId,
      });
    });

    return NextResponse.json(
      { ok: true, registration: toRegistrationSnapshot(updated) } satisfies RegistrationResponse,
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    return errorResponse(error, "api:registrations:proof");
  }
}
