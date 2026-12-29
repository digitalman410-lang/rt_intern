import { z } from "zod";

import {
  ADMIN_REASON_MAX_LENGTH,
  ADMIN_REASON_MIN_LENGTH,
  ADMIN_TEXT_MAX_LENGTH,
  isDepartmentId,
} from "./constants";

/** Shared admin input schemas (server validation; messages are English). */

function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

const reasonField = z
  .string({ error: "Enter a reason" })
  .trim()
  .min(ADMIN_REASON_MIN_LENGTH, `Reason must be at least ${ADMIN_REASON_MIN_LENGTH} characters`)
  .max(ADMIN_REASON_MAX_LENGTH, `Reason must be at most ${ADMIN_REASON_MAX_LENGTH} characters`);

const departmentField = z
  .string({ error: "Choose a department" })
  .trim()
  .refine(isDepartmentId, "Choose a valid department");

const representativeField = z
  .string({ error: "Enter the RTGroup representative" })
  .trim()
  .min(2, "Representative name must be at least 2 characters")
  .max(ADMIN_TEXT_MAX_LENGTH, `Representative name must be at most ${ADMIN_TEXT_MAX_LENGTH} characters`);

const signatureField = z
  .string({ error: "Type your signature" })
  .trim()
  .min(2, "Type your signature to confirm")
  .max(ADMIN_TEXT_MAX_LENGTH, `Signature must be at most ${ADMIN_TEXT_MAX_LENGTH} characters`);

function checkDecisionSignature(
  values: { representative: string; signature: string },
  ctx: z.RefinementCtx,
): void {
  if (
    collapseSpaces(values.signature).toLowerCase() !==
    collapseSpaces(values.representative).toLowerCase()
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["signature"],
      message: "Typed signature must match the RTGroup representative's name",
    });
  }
}

export const adminLoginSchema = z.object({
  email: z
    .string({ error: "Email is required" })
    .trim()
    .min(1, "Email is required")
    .max(254, "Email is too long")
    .pipe(z.email("Enter a valid email address")),
  password: z
    .string({ error: "Password is required" })
    .min(1, "Password is required")
    .max(200, "Password is too long"),
});
export type AdminLoginInput = z.infer<typeof adminLoginSchema>;

export const paymentRejectionSchema = z.object({
  reason: reasonField,
});
export type PaymentRejectionInput = z.infer<typeof paymentRejectionSchema>;

export const departmentAssignmentSchema = z.object({
  departmentAssigned: departmentField,
});
export type DepartmentAssignmentInput = z.infer<typeof departmentAssignmentSchema>;

export const approveRegistrationSchema = z
  .object({
    departmentAssigned: departmentField,
    representative: representativeField,
    signature: signatureField,
  })
  .superRefine(checkDecisionSignature);
export type ApproveRegistrationInput = z.infer<typeof approveRegistrationSchema>;

export const rejectRegistrationSchema = z
  .object({
    reason: reasonField,
    representative: representativeField,
    signature: signatureField,
  })
  .superRefine(checkDecisionSignature);
export type RejectRegistrationInput = z.infer<typeof rejectRegistrationSchema>;
