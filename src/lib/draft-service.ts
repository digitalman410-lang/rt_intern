import type { Types } from "mongoose";

import { DRAFT_TTL_MS, MAX_FORM_STEP } from "./constants";
import { Draft, type DraftDoc } from "./models";
import { normalizePhone } from "./phone";
import type { DraftData } from "./schemas";

/**
 * Server-side helpers for drafts: serialization, phone normalization and
 * freshness comparison. Newest `updatedAt` wins; when timestamps tie, the
 * higher `version` wins.
 */

export interface SerializedDraft {
  data: DraftData;
  currentStep: number;
  version: number;
  updatedAt: string;
}

export interface DraftFreshnessInput {
  updatedAt: string | Date;
  version: number;
}

export function clampStep(value: unknown): number {
  const step = typeof value === "number" ? Math.trunc(value) : Number(value);
  if (!Number.isFinite(step)) return 1;
  return Math.min(Math.max(step, 1), MAX_FORM_STEP);
}

/** Stored phone numbers are normalized when valid, so resume lookup by phone works. */
export function normalizeDraftData(data: DraftData): DraftData {
  const phone = typeof data.phone === "string" ? normalizePhone(data.phone) : null;
  if (phone && phone !== data.phone) {
    return { ...data, phone };
  }
  return data;
}

/** All stored spellings a normalized phone may have (old drafts may be raw). */
export function phoneLookupValues(normalizedPhone: string): string[] {
  const local = `0${normalizedPhone.slice(4)}`;
  return normalizedPhone === local ? [normalizedPhone] : [normalizedPhone, local];
}

function canonicalPhone(value: unknown): string | null {
  return typeof value === "string" ? normalizePhone(value) : null;
}

/** True when the phone number stored on a draft differs from the new data. */
export function draftPhoneChanged(existingData: unknown, nextData: DraftData): boolean {
  const existingPhone =
    typeof existingData === "object" && existingData !== null
      ? canonicalPhone((existingData as { phone?: unknown }).phone)
      : null;
  return existingPhone !== canonicalPhone(nextData.phone);
}

/** Positive when `incoming` is newer than `existing`. */
export function compareDraftFreshness(
  incoming: DraftFreshnessInput,
  existing: Pick<DraftDoc, "updatedAt" | "version">,
): number {
  const incomingMs = new Date(incoming.updatedAt).getTime();
  const existingMs = new Date(existing.updatedAt).getTime();
  if (incomingMs !== existingMs) return incomingMs - existingMs;
  return incoming.version - existing.version;
}

export function toSerializedDraft(
  doc: Pick<DraftDoc, "data" | "currentStep" | "version" | "updatedAt">,
): SerializedDraft {
  return {
    data: normalizeDraftData((doc.data ?? {}) as DraftData),
    currentStep: clampStep(doc.currentStep),
    version: doc.version ?? 0,
    updatedAt: new Date(doc.updatedAt).toISOString(),
  };
}

export function isExpired(expiresAt: Date | undefined | null, now = Date.now()): boolean {
  return !expiresAt || expiresAt.getTime() <= now;
}

export function newDraftExpiry(now = Date.now()): Date {
  return new Date(now + DRAFT_TTL_MS);
}

/** 0788 123 456 -> 0788 *** 456 (safe to show back to the student). */
export function maskPhone(phone: string): string {
  const match = /^\+250(7[2389]\d)(\d{3})(\d{3})$/.exec(phone);
  if (!match) return phone;
  return `0${match[1]} *** ${match[3]}`;
}

/**
 * Attach the current device's token hash to a draft and detach it from any
 * other draft that had it (a device holds one draft at a time). Other drafts
 * left without any device are deleted.
 */
export async function linkDeviceToken(
  tokenHash: string,
  targetId: Types.ObjectId,
): Promise<void> {
  const others = await Draft.find({
    tokenHashes: tokenHash,
    _id: { $ne: targetId },
  })
    .select("_id")
    .lean();

  if (others.length > 0) {
    const ids = others.map((other) => other._id);
    await Draft.updateMany({ _id: { $in: ids } }, { $pull: { tokenHashes: tokenHash } });
    await Draft.deleteMany({ _id: { $in: ids }, tokenHashes: { $size: 0 } });
  }

  await Draft.updateOne({ _id: targetId }, { $addToSet: { tokenHashes: tokenHash } });
}
