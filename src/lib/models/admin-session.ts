import { Schema, model, models, type Model, type Types } from "mongoose";

/**
 * Server-side admin sessions. The raw session token lives only in an httpOnly
 * cookie; this collection stores its SHA-256 hash and an expiry (TTL index).
 */
export interface AdminSessionDoc {
  tokenHash: string;
  adminId: Types.ObjectId;
  expiresAt: Date;
  ip?: string;
  userAgent?: string;
  createdAt: Date;
}

const adminSessionSchema = new Schema<AdminSessionDoc>(
  {
    tokenHash: { type: String, required: true, unique: true },
    adminId: { type: Schema.Types.ObjectId, ref: "AdminUser", required: true, index: true },
    expiresAt: { type: Date, required: true },
    ip: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 400 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

adminSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AdminSession: Model<AdminSessionDoc> =
  (models.AdminSession as Model<AdminSessionDoc> | undefined) ??
  model<AdminSessionDoc>("AdminSession", adminSessionSchema);
