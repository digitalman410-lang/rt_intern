import { createHash, randomBytes } from "node:crypto";
import { Readable } from "node:stream";

import type { GridFSBucket, ObjectId as ObjectIdType } from "mongodb";
import { GridFSBucket as GridFSBucketCtor } from "mongodb";
import mongoose, { Types } from "mongoose";

import {
  PROOF_BUCKET_NAME,
  PROOF_MAX_BYTES,
  type ProofMimeType,
} from "./constants";
import { connectDB } from "./db";
import type { PaymentProof } from "./models";

/**
 * Private payment-proof storage in GridFS (bucket `proofs`). Files are only
 * served through an authorised route handler, never from `public/`.
 */

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Detect the real file type from magic bytes (never trust the client MIME). */
export function detectProofMime(buffer: Buffer): ProofMimeType | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return "image/png";
  }
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString("latin1") === "%PDF-") {
    return "application/pdf";
  }
  return null;
}

export function extensionForProofMime(mime: ProofMimeType): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "application/pdf":
      return "pdf";
  }
}

export function isValidProofSize(size: number): boolean {
  return Number.isFinite(size) && size > 0 && size <= PROOF_MAX_BYTES;
}

/** Safe display filename: no path segments, control characters or markup. */
export function sanitizeProofFilename(input: string, mime: ProofMimeType): string {
  const base = (input || "").split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"|?*]+/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  if (!cleaned) return `proof.${extensionForProofMime(mime)}`;
  return cleaned;
}

async function getProofBucket(): Promise<GridFSBucket> {
  await connectDB();
  const db = mongoose.connection.db;
  if (!db) throw new Error("Database connection is not ready");
  return new GridFSBucketCtor(db, { bucketName: PROOF_BUCKET_NAME });
}

export interface UploadProofInput {
  buffer: Buffer;
  registrationId: Types.ObjectId | string;
  regNumber: string;
  contentType: ProofMimeType;
  originalFilename: string;
}

export async function uploadProofToGridFs(input: UploadProofInput): Promise<PaymentProof> {
  const bucket = await getProofBucket();
  const uploadedAt = new Date();
  const extension = extensionForProofMime(input.contentType);
  const storedName = `${input.regNumber}-proof-${uploadedAt.getTime()}-${randomBytes(4).toString("hex")}.${extension}`;

  const stream = bucket.openUploadStream(storedName, {
    metadata: {
      registrationId: String(input.registrationId),
      regNumber: input.regNumber,
      contentType: input.contentType,
      originalFilename: input.originalFilename,
    },
  });
  const fileId = stream.id as ObjectIdType;

  await new Promise<void>((resolve, reject) => {
    stream.once("error", reject);
    stream.once("finish", () => resolve());
    stream.end(input.buffer);
  });

  return {
    fileId: new Types.ObjectId(String(fileId)),
    filename: input.originalFilename,
    contentType: input.contentType,
    size: input.buffer.length,
    sha256: createHash("sha256").update(input.buffer).digest("hex"),
    uploadedAt,
  };
}

export async function deleteProofFromGridFs(fileId: Types.ObjectId | string): Promise<void> {
  try {
    const bucket = await getProofBucket();
    const id = typeof fileId === "string" ? new Types.ObjectId(fileId) : fileId;
    await bucket.delete(id);
  } catch (error) {
    // Removing an orphan/old file must never fail the request.
    console.error(
      "[proofs] Could not delete GridFS file:",
      error instanceof Error ? error.message : error,
    );
  }
}

export async function proofFileExists(fileId: Types.ObjectId): Promise<boolean> {
  const bucket = await getProofBucket();
  const files = await bucket.find({ _id: fileId }).limit(1).toArray();
  return files.length > 0;
}

export async function openProofDownloadStream(fileId: Types.ObjectId): Promise<Readable> {
  const bucket = await getProofBucket();
  return bucket.openDownloadStream(fileId);
}
