import { Schema, model, models, type Model } from "mongoose";

/** Admin accounts. Created by the seed script (`npm run seed:admin`). */
export interface AdminUserDoc {
  name: string;
  email: string;
  /** scrypt hash (see src/lib/crypto.ts). Hidden from queries unless explicitly selected. */
  passwordHash: string;
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const adminUserSchema = new Schema<AdminUserDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: { type: String, required: true, select: false },
    isActive: { type: Boolean, required: true, default: true },
    lastLoginAt: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

export const AdminUser: Model<AdminUserDoc> =
  (models.AdminUser as Model<AdminUserDoc> | undefined) ??
  model<AdminUserDoc>("AdminUser", adminUserSchema);
