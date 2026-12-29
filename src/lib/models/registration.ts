import { Schema, model, models, type Model, type Types } from "mongoose";

import {
  DEPARTMENT_IDS,
  EVENT,
  PAYMENT_METHODS,
  PROOF_ALLOWED_MIME_TYPES,
  SUBMITTED_STATUSES,
  type DepartmentId,
  type PaymentMethod,
  type ProofMimeType,
  type SubmittedStatus,
} from "../constants";
import type { RegistrationFormData } from "../schemas";

/**
 * Submitted registration. Created only from a fully validated form; the server
 * decides the registration number, fee and initial status (AWAITING_PAYMENT).
 * Payment proofs live in GridFS (`proofs` bucket) and are referenced here.
 */
export interface PaymentProof {
  fileId: Types.ObjectId;
  filename: string;
  contentType: ProofMimeType;
  size: number;
  sha256: string;
  uploadedAt: Date;
}

export interface PaymentInfo {
  method: PaymentMethod;
  transactionId?: string;
  paidAt?: Date;
  submittedAt?: Date;
  proof?: PaymentProof;
  rejectionReason?: string;
  rejectedAt?: Date;
  rejectedBy?: Types.ObjectId;
  verifiedBy?: Types.ObjectId;
  verifiedAt?: Date;
  /** Number of proof submissions so far (resubmissions after rejection included). */
  submissions: number;
}

export interface StatusHistoryEntry {
  status: SubmittedStatus;
  at: Date;
  by?: Types.ObjectId;
  byName?: string;
  reason?: string;
}

export interface RegistrationDoc {
  regNumber: string;
  status: SubmittedStatus;
  form: RegistrationFormData;
  feeRwf: number;
  currency: (typeof EVENT)["currency"];
  payment: PaymentInfo;
  paymentVerified: boolean;
  departmentAssigned?: DepartmentId;
  /** RTGroup Representative — the admin who approved/rejected. */
  representative?: string;
  /** Typed admin signature. */
  adminSignature?: string;
  statusHistory: StatusHistoryEntry[];
  submittedAt: Date;
  approvedAt?: Date;
  rejectedAt?: Date;
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const paymentProofSchema = new Schema<PaymentProof>(
  {
    fileId: { type: Schema.Types.ObjectId, required: true },
    filename: { type: String, required: true, trim: true },
    contentType: { type: String, enum: [...PROOF_ALLOWED_MIME_TYPES], required: true },
    size: { type: Number, required: true, min: 0 },
    sha256: { type: String, required: true },
    uploadedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const paymentSchema = new Schema<PaymentInfo>(
  {
    method: { type: String, enum: [...PAYMENT_METHODS], required: true, default: "MOMO" },
    transactionId: { type: String, trim: true, uppercase: true },
    paidAt: { type: Date },
    submittedAt: { type: Date },
    proof: { type: paymentProofSchema },
    rejectionReason: { type: String, trim: true },
    rejectedAt: { type: Date },
    rejectedBy: { type: Schema.Types.ObjectId, ref: "AdminUser" },
    verifiedBy: { type: Schema.Types.ObjectId, ref: "AdminUser" },
    verifiedAt: { type: Date },
    submissions: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const statusHistorySchema = new Schema<StatusHistoryEntry>(
  {
    status: { type: String, enum: [...SUBMITTED_STATUSES], required: true },
    at: { type: Date, required: true, default: Date.now },
    by: { type: Schema.Types.ObjectId, ref: "AdminUser" },
    byName: { type: String, trim: true },
    reason: { type: String, trim: true },
  },
  { _id: false },
);

const registrationSchema = new Schema<RegistrationDoc>(
  {
    regNumber: { type: String, required: true, unique: true, trim: true },
    status: {
      type: String,
      enum: [...SUBMITTED_STATUSES],
      required: true,
      default: "AWAITING_PAYMENT",
    },
    form: { type: Schema.Types.Mixed, required: true },
    feeRwf: { type: Number, required: true, default: EVENT.feeRwf, immutable: true },
    currency: { type: String, required: true, default: EVENT.currency, immutable: true },
    payment: {
      type: paymentSchema,
      default: () => ({ method: "MOMO", submissions: 0 }),
    },
    paymentVerified: { type: Boolean, required: true, default: false },
    departmentAssigned: { type: String, enum: [...DEPARTMENT_IDS] },
    representative: { type: String, trim: true },
    adminSignature: { type: String, trim: true },
    statusHistory: { type: [statusHistorySchema], default: [] },
    submittedAt: { type: Date, required: true, default: Date.now },
    approvedAt: { type: Date },
    rejectedAt: { type: Date },
    rejectionReason: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false, minimize: false },
);

registrationSchema.index({ status: 1 });
registrationSchema.index({ paymentVerified: 1 });
registrationSchema.index({ "form.phone": 1, submittedAt: -1 });
registrationSchema.index({ "form.fullName": 1 });
registrationSchema.index({ "form.preferredDepartment": 1 });
registrationSchema.index({ departmentAssigned: 1 });
registrationSchema.index({ submittedAt: -1 });
// A MoMo transaction ID can belong to one registration only.
registrationSchema.index(
  { "payment.transactionId": 1 },
  {
    unique: true,
    partialFilterExpression: { "payment.transactionId": { $type: "string" } },
  },
);

export const Registration: Model<RegistrationDoc> =
  (models.Registration as Model<RegistrationDoc> | undefined) ??
  model<RegistrationDoc>("Registration", registrationSchema);
