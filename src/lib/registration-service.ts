import type { Types } from "mongoose";

import type { RegistrationPaymentSnapshot, RegistrationSnapshot } from "./api-types";
import { EVENT } from "./constants";
import type { RegistrationDoc } from "./models";
import { nextRegistrationNumber, Registration } from "./models";
import { isDuplicateKeyError } from "./mongo-errors";
import type { RegistrationFormData } from "./schemas";
import { normalizeRegistrationNumber } from "./registration-cookie";

/**
 * Server-side helpers for submitted registrations: snapshot projection and
 * creation. The server always decides registration number, fee and status.
 */

function iso(value: Date | string | undefined | null): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function normalizeTransactionId(value: string): string {
  return value.trim().toUpperCase();
}

/** Owner-facing snapshot of a registration (no internal ids, hashes or admin ids). */
export function toRegistrationSnapshot(doc: RegistrationDoc): RegistrationSnapshot {
  const payment = doc.payment ?? { method: "MOMO" as const, submissions: 0 };
  const proof = payment.proof;

  const paymentSnapshot: RegistrationPaymentSnapshot = {
    method: payment.method ?? "MOMO",
    ...(payment.transactionId ? { transactionId: payment.transactionId } : {}),
    ...(iso(payment.submittedAt) ? { submittedAt: iso(payment.submittedAt) } : {}),
    ...(proof
      ? {
          proof: {
            filename: proof.filename,
            contentType: proof.contentType,
            size: proof.size,
            uploadedAt: iso(proof.uploadedAt) ?? new Date(0).toISOString(),
          },
        }
      : {}),
    ...(payment.rejectionReason ? { rejectionReason: payment.rejectionReason } : {}),
  };

  const statusHistory = (doc.statusHistory ?? []).map((entry) => ({
    status: entry.status,
    at: iso(entry.at) ?? new Date(0).toISOString(),
    ...(entry.byName ? { byName: entry.byName } : {}),
    ...(entry.reason ? { reason: entry.reason } : {}),
  }));

  return {
    regNumber: doc.regNumber,
    status: doc.status,
    feeRwf: doc.feeRwf ?? EVENT.feeRwf,
    currency: doc.currency ?? EVENT.currency,
    form: doc.form as RegistrationFormData,
    payment: paymentSnapshot,
    paymentVerified: Boolean(doc.paymentVerified),
    ...(doc.departmentAssigned ? { departmentAssigned: doc.departmentAssigned } : {}),
    ...(doc.representative ? { representative: doc.representative } : {}),
    ...(doc.adminSignature ? { adminSignature: doc.adminSignature } : {}),
    statusHistory,
    submittedAt: iso(doc.submittedAt) ?? new Date(0).toISOString(),
    ...(iso(doc.approvedAt) ? { approvedAt: iso(doc.approvedAt) } : {}),
    ...(iso(doc.rejectedAt) ? { rejectedAt: iso(doc.rejectedAt) } : {}),
    ...(doc.rejectionReason ? { rejectionReason: doc.rejectionReason } : {}),
  };
}

/**
 * Create a submitted registration from an already validated + normalized form.
 * Registration numbers come from the atomic `HSW-2027-0001` counter; if a
 * concurrent insert ever collides, a fresh number is allocated.
 */
export async function createRegistrationFromData(
  form: RegistrationFormData,
): Promise<RegistrationDoc & { _id: Types.ObjectId }> {
  const now = new Date();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const regNumber = await nextRegistrationNumber();
    try {
      const doc = await Registration.create({
        regNumber,
        status: "AWAITING_PAYMENT",
        form,
        feeRwf: EVENT.feeRwf,
        currency: EVENT.currency,
        payment: { method: "MOMO", submissions: 0 },
        paymentVerified: false,
        statusHistory: [
          { status: "AWAITING_PAYMENT", at: now, reason: "Registration submitted" },
        ],
        submittedAt: now,
      });
      return doc;
    } catch (error) {
      if (isDuplicateKeyError(error) && attempt < 2) continue;
      throw error;
    }
  }

  throw new Error("Could not create the registration");
}

export async function findRegistrationByNumber(
  regNumber: string,
): Promise<RegistrationDoc | null> {
  return Registration.findOne({ regNumber: normalizeRegistrationNumber(regNumber) });
}

/** Lookup requires both the registration number and the phone used on the form. */
export async function findRegistrationForLookup(
  regNumber: string,
  normalizedPhone: string,
): Promise<RegistrationDoc | null> {
  const normalized = normalizeRegistrationNumber(regNumber);
  if (!normalized) return null;
  return Registration.findOne({ regNumber: normalized, "form.phone": normalizedPhone });
}
