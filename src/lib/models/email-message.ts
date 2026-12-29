import { Schema, model, models, type Model, type Types } from "mongoose";

export const EMAIL_STATUSES = ["QUEUED", "SENT", "FAILED", "MOCK"] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

export const EMAIL_PROVIDERS = ["mock", "resend", "smtp"] as const;
export type EmailProvider = (typeof EMAIL_PROVIDERS)[number];

/**
 * Log of every outgoing email with provider status, error and timestamps.
 * `dedupeKey` (unique, optional) prevents duplicate sends on retries.
 */
export interface EmailMessageDoc {
  to: string;
  subject: string;
  text: string;
  html?: string;
  template: string;
  status: EmailStatus;
  provider: EmailProvider;
  providerMessageId?: string;
  error?: string;
  attempts: number;
  dedupeKey?: string;
  registrationId?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
  sentAt?: Date;
}

const emailMessageSchema = new Schema<EmailMessageDoc>(
  {
    to: { type: String, required: true, trim: true, lowercase: true, index: true },
    subject: { type: String, required: true },
    text: { type: String, required: true },
    html: { type: String },
    template: { type: String, required: true, trim: true },
    status: { type: String, enum: [...EMAIL_STATUSES], required: true, default: "QUEUED" },
    provider: { type: String, enum: [...EMAIL_PROVIDERS], required: true, default: "mock" },
    providerMessageId: { type: String, trim: true },
    error: { type: String },
    attempts: { type: Number, required: true, default: 1, min: 0 },
    dedupeKey: { type: String, trim: true },
    registrationId: { type: Schema.Types.ObjectId, ref: "Registration", index: true },
    sentAt: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

emailMessageSchema.index({ createdAt: -1 });
emailMessageSchema.index(
  { dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } },
);

export const EmailMessage: Model<EmailMessageDoc> =
  (models.EmailMessage as Model<EmailMessageDoc> | undefined) ??
  model<EmailMessageDoc>("EmailMessage", emailMessageSchema);
