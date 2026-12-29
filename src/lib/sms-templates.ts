import { formatRwf, type SubmittedStatus } from "./constants";

/**
 * SMS message templates (bilingual, concise). Every message is logged with its
 * `template` name. All bodies are plain text without special characters so
 * they can travel over any SMS provider.
 */

export interface SmsTemplate {
  template: string;
  body: string;
}

const MAX_REASON_LENGTH = 140;

function shortenReason(reason: string): string {
  const clean = reason.replace(/\s+/g, " ").trim();
  if (clean.length <= MAX_REASON_LENGTH) return clean;
  return `${clean.slice(0, MAX_REASON_LENGTH - 3)}...`;
}

/** Ends a reason with a period unless it already ends with punctuation. */
function endSentence(text: string): string {
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}

/** 6-digit code to resume a saved draft on another device. Valid 10 minutes. */
export function resumeCodeSms(code: string): SmsTemplate {
  return {
    template: "resume_code",
    body: `HSW-2027: Kode yo kugarura ifishi ni ${code}. Irangira mu minota 10. Resume code: ${code} (valid 10 min).`,
  };
}

/** Confirmation after any registration is submitted (new flow: Pay now). */
export function registrationReceivedSms(input: {
  regNumber: string;
  feeRwf: number;
}): SmsTemplate {
  const fee = formatRwf(input.feeRwf);
  return {
    template: "registration_received",
    body: `HSW-2027: Twakiriye iyandikishwa yawe. Nimero: ${input.regNumber}. Irategereje kwishyura ${fee} kuri MoMo, hanyuma wohereze icyemezo kuri /payment. / Registration received. Pay ${fee} via MoMo, then upload your proof at /payment.`,
  };
}

/** Confirmation after a registration is submitted with "pay later". */
export function savedPayLaterSms(input: {
  regNumber: string;
  feeRwf: number;
}): SmsTemplate {
  const fee = formatRwf(input.feeRwf);
  return {
    template: "saved_pay_later",
    body: `HSW-2027: Ifishi yawe yabitswe. Nimero: ${input.regNumber}. Wishyura ${fee} kuri MoMo hanyuma wohereze icyemezo kuri /status. / Registration saved. Pay ${fee} via MoMo, then submit your proof from /status.`,
  };
}

/** Payment proof received and waiting for admin verification. */
export function proofReceivedSms(input: { regNumber: string }): SmsTemplate {
  return {
    template: "proof_received",
    body: `HSW-2027: Twakiriye icyemezo cy'ubwishyu cya ${input.regNumber}. Kigenzurwa. / We received your payment proof for ${input.regNumber}. Verification is pending.`,
  };
}

/** Payment proof rejected — a new proof can be submitted. */
export function proofRejectedSms(input: {
  regNumber: string;
  reason: string;
}): SmsTemplate {
  return {
    template: "proof_rejected",
    body: `HSW-2027: Icyemezo cy'ubwishyu cya ${input.regNumber} cyanze. Impamvu/Reason: ${endSentence(shortenReason(input.reason))} Ongera wohereze icyemezo gishya kuri /payment. / Submit a new proof from /payment.`,
  };
}

/** Payment verified by an admin; final approval is still pending. */
export function paymentVerifiedSms(input: { regNumber: string }): SmsTemplate {
  return {
    template: "payment_verified",
    body: `HSW-2027: Ubwishyu bwa ${input.regNumber} bwemejwe. Iyandikishwa irategereje icyemezo gisoza. / Payment for ${input.regNumber} is verified. Final approval is pending.`,
  };
}

/** Registration approved. */
export function registrationApprovedSms(input: {
  regNumber: string;
  departmentName: string;
}): SmsTemplate {
  const department = input.departmentName || "HSW-2027";
  return {
    template: "registration_approved",
    body: `HSW-2027: Yemejwe! ${input.regNumber} yemejwe mu ishami rya ${department}. Reba kuri /status. / Approved! Your registration is confirmed for ${department}.`,
  };
}

/** Registration rejected. */
export function registrationRejectedSms(input: {
  regNumber: string;
  reason: string;
}): SmsTemplate {
  return {
    template: "registration_rejected",
    body: `HSW-2027: Iyandikishwa ${input.regNumber} yanzwe. Impamvu/Reason: ${endSentence(shortenReason(input.reason))} Reba kuri /status. / Your registration was rejected.`,
  };
}

/** Payment reminder for a registration that is still awaiting payment. */
export function paymentReminderSms(input: {
  regNumber: string;
  feeRwf: number;
}): SmsTemplate {
  const fee = formatRwf(input.feeRwf);
  return {
    template: "payment_reminder",
    body: `HSW-2027: Iyandikishwa ${input.regNumber} irategereje kwishyura. Wishyura ${fee} ukoresheje MoMo hanyuma wohereze icyemezo kuri /payment. / Payment of ${fee} is still awaited.`,
  };
}

/**
 * Template used by the admin "Resend SMS" action: picks the message that
 * matches the registration's current state.
 */
export function smsForRegistrationStatus(input: {
  regNumber: string;
  status: SubmittedStatus;
  feeRwf: number;
  paymentVerified: boolean;
  rejectionReason?: string;
  departmentAssignedName?: string;
}): SmsTemplate {
  switch (input.status) {
    case "APPROVED":
      return registrationApprovedSms({
        regNumber: input.regNumber,
        departmentName: input.departmentAssignedName ?? "",
      });
    case "REJECTED":
      return registrationRejectedSms({
        regNumber: input.regNumber,
        reason: input.rejectionReason ?? "Check your registration status",
      });
    case "PAYMENT_SUBMITTED":
      return input.paymentVerified
        ? paymentVerifiedSms({ regNumber: input.regNumber })
        : proofReceivedSms({ regNumber: input.regNumber });
    case "AWAITING_PAYMENT":
    default:
      if (input.rejectionReason) {
        return proofRejectedSms({
          regNumber: input.regNumber,
          reason: input.rejectionReason,
        });
      }
      return paymentReminderSms({
        regNumber: input.regNumber,
        feeRwf: input.feeRwf,
      });
  }
}
