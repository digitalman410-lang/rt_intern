import { Schema, model, models, type Model } from "mongoose";

import { MAX_FORM_STEP } from "../constants";
import type { DraftData } from "../schemas";

/**
 * A draft is an unsubmitted registration, linked to one or more devices by
 * SHA-256 hashes of random tokens stored in httpOnly cookies. Drafts expire
 * 60 days after their last activity (TTL index on `expiresAt`).
 */
export interface DraftResumeState {
  codeHash?: string;
  codeExpiresAt?: Date;
  attempts: number;
  lastSentAt?: Date;
  windowStartedAt?: Date;
  sendsInWindow: number;
}

export interface DraftDoc {
  tokenHashes: string[];
  data: DraftData;
  currentStep: number;
  version: number;
  /** Client-authoritative timestamp; newest `updatedAt` wins when syncing. */
  updatedAt: Date;
  expiresAt: Date;
  resume: DraftResumeState;
  createdAt: Date;
}

const resumeStateSchema = new Schema<DraftResumeState>(
  {
    codeHash: { type: String },
    codeExpiresAt: { type: Date },
    attempts: { type: Number, default: 0, min: 0 },
    lastSentAt: { type: Date },
    windowStartedAt: { type: Date },
    sendsInWindow: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const draftSchema = new Schema<DraftDoc>(
  {
    tokenHashes: {
      type: [String],
      required: true,
      validate: {
        validator: (value: string[]) => Array.isArray(value) && value.length > 0,
        message: "At least one token hash is required",
      },
    },
    data: { type: Schema.Types.Mixed, required: true, default: () => ({}) },
    currentStep: { type: Number, required: true, min: 1, max: MAX_FORM_STEP, default: 1 },
    version: { type: Number, required: true, min: 0, default: 0 },
    updatedAt: { type: Date, required: true, default: Date.now },
    expiresAt: { type: Date, required: true },
    resume: {
      type: resumeStateSchema,
      default: () => ({ attempts: 0, sendsInWindow: 0 }),
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    minimize: false,
  },
);

// TTL: MongoDB removes drafts once `expiresAt` passes.
draftSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
// Lookup by cookie token hash (unique across drafts, even within arrays).
draftSchema.index({ tokenHashes: 1 }, { unique: true });
// Resume-by-phone lookup: newest draft for a normalized phone number.
draftSchema.index({ "data.phone": 1, updatedAt: -1 });

export const Draft: Model<DraftDoc> =
  (models.Draft as Model<DraftDoc> | undefined) ??
  model<DraftDoc>("Draft", draftSchema);
