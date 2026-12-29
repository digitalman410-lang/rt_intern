import { Schema, model, models, type Model, type Types } from "mongoose";

export const SMS_STATUSES = ["QUEUED", "SENT", "FAILED", "MOCK"] as const;
export type SmsStatus = (typeof SMS_STATUSES)[number];

export const SMS_PROVIDERS = ["mock", "pindo"] as const;
export type SmsProvider = (typeof SMS_PROVIDERS)[number];

/**
 * Every SMS attempt is logged here with its provider status, error and time.
 * `dedupeKey` (unique, optional) prevents duplicate sends on double clicks.
 */
export interface SmsMessageDoc {
  to: string;
  body: string;
  template: string;
  status: SmsStatus;
  provider: SmsProvider;
  providerMessageId?: string;
  error?: string;
  attempts: number;
  dedupeKey?: string;
  registrationId?: Types.ObjectId;
  draftId?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
  sentAt?: Date;
}

const smsMessageSchema = new Schema<SmsMessageDoc>(
  {
    to: { type: String, required: true, trim: true, index: true },
    body: { type: String, required: true },
    template: { type: String, required: true, trim: true },
    status: { type: String, enum: [...SMS_STATUSES], required: true, default: "QUEUED" },
    provider: { type: String, enum: [...SMS_PROVIDERS], required: true, default: "mock" },
    providerMessageId: { type: String, trim: true },
    error: { type: String },
    attempts: { type: Number, required: true, default: 1, min: 0 },
    dedupeKey: { type: String, trim: true },
    registrationId: { type: Schema.Types.ObjectId, ref: "Registration", index: true },
    draftId: { type: Schema.Types.ObjectId, ref: "Draft" },
    sentAt: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

smsMessageSchema.index({ createdAt: -1 });
smsMessageSchema.index(
  { dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } },
);

export const SmsMessage: Model<SmsMessageDoc> =
  (models.SmsMessage as Model<SmsMessageDoc> | undefined) ??
  model<SmsMessageDoc>("SmsMessage", smsMessageSchema);
