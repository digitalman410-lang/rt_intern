import { Schema, model, models, type Model, type Types } from "mongoose";

export const AUDIT_ENTITY_TYPES = [
  "registration",
  "admin",
  "sms",
  "auth",
  "system",
] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];

/** Append-only log of every admin action (login, payment verification, SMS resend, …). */
export interface AuditLogDoc {
  actorId?: Types.ObjectId;
  actorName: string;
  actorEmail: string;
  action: string;
  entityType: AuditEntityType;
  entityId?: string;
  summary: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<AuditLogDoc>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "AdminUser" },
    actorName: { type: String, required: true, trim: true },
    actorEmail: { type: String, required: true, trim: true, lowercase: true },
    action: { type: String, required: true, trim: true, index: true },
    entityType: { type: String, enum: [...AUDIT_ENTITY_TYPES], required: true },
    entityId: { type: String, trim: true },
    summary: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed },
    ip: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 400 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, minimize: false },
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });

export const AuditLog: Model<AuditLogDoc> =
  (models.AuditLog as Model<AuditLogDoc> | undefined) ??
  model<AuditLogDoc>("AuditLog", auditLogSchema);
