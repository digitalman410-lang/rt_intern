import { EVENT, formatRwf, type SubmittedStatus } from "./constants";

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

function cleanLine(value: string | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface RegistrationReceivedInput {
  regNumber: string;
  feeRwf: number;
  fullName?: string;
  momoCode?: string;
  momoName?: string;
  paymentUrl?: string;
  statusUrl?: string;
  programName?: string;
}

export interface RegistrationReceivedMessage extends SmsTemplate {
  subject: string;
  text: string;
  html: string;
}

/**
 * Confirmation after any registration is submitted (new flow: Pay now).
 * Shared content for both SMS and email: thanks the applicant for choosing the
 * HSW-2027 internship, then lists payment details and the proof-upload link.
 */
export function registrationReceivedMessage(
  input: RegistrationReceivedInput,
): RegistrationReceivedMessage {
  const program = cleanLine(input.programName) || `${EVENT.code} internship`;
  const fee = formatRwf(input.feeRwf);
  const regNumber = input.regNumber;
  const fullName = cleanLine(input.fullName);
  const momoCode = cleanLine(input.momoCode);
  const momoName = cleanLine(input.momoName);
  const paymentUrl =
    cleanLine(input.paymentUrl) || `/payment?reg=${encodeURIComponent(regNumber)}`;
  const statusUrl =
    cleanLine(input.statusUrl) || `/status?reg=${encodeURIComponent(regNumber)}`;
  const momoRw = momoCode
    ? `Mobile Money kode ${momoCode}${momoName ? ` (${momoName})` : ""}`
    : "Mobile Money";
  const momoEn = momoCode
    ? `Mobile Money code ${momoCode}${momoName ? ` (${momoName})` : ""}`
    : "Mobile Money";

  const body = `Urakoze guhitamo kwiyandikisha muri ${program}. Nimero: ${regNumber}. Wishyura ${fee} kuri ${momoRw}, wandike ${regNumber} nka reference, hanyuma wohereze icyemezo: ${paymentUrl}. Reba status: ${statusUrl}. / Thank you for choosing to register for ${program}. Pay ${fee} via ${momoEn}, ref ${regNumber}; upload proof: ${paymentUrl}.`;

  const subject = `Urakoze guhitamo kwiyandikisha muri ${program} - ${regNumber}`;
  const text = [
    fullName ? `Muraho ${fullName},` : "Muraho,",
    "",
    `Urakoze guhitamo kwiyandikisha muri ${program}.`,
    "",
    `Nimero y'iyandikishwa / Registration number: ${regNumber}`,
    "Status: Itegereje kwishyura / Awaiting payment",
    `Amafaranga / Fee: ${fee}`,
    `Kwishyura / Payment: ${momoRw}`,
    `Reference: ${regNumber}`,
    `Ohereza icyemezo cy'ubwishyu / Upload payment proof: ${paymentUrl}`,
    `Reba status / Check status: ${statusUrl}`,
    "",
    "Nyuma yo kohereza icyemezo cy'ubwishyu, abayobozi ba RTGroup bazagenzura ubwishyu bwawe bakanemeza iyandikishwa. Uzamenyeshwa kuri nimero yawe.",
    "",
    "---",
    "",
    fullName ? `Hello ${fullName},` : "Hello,",
    "",
    `Thank you for choosing to register for ${program}.`,
    "",
    "After you upload your proof, RTGroup admins will verify your payment and confirm your registration. You will be notified by SMS and email.",
    "",
    `RTGroup - ${EVENT.name}`,
    EVENT.location,
    EVENT.tagline,
  ].join("\n");

  const safeProgram = escapeHtml(program);
  const safeFullName = escapeHtml(fullName);
  const safeRegNumber = escapeHtml(regNumber);
  const safeFee = escapeHtml(fee);
  const safeMomo = escapeHtml(momoRw);
  const safePaymentUrl = escapeHtml(paymentUrl);
  const safeStatusUrl = escapeHtml(statusUrl);
  const rows: Array<[string, string]> = [
    ["Nimero y'iyandikishwa / Registration number", safeRegNumber],
    ["Status", "Itegereje kwishyura / Awaiting payment"],
    ["Amafaranga / Fee", safeFee],
    ["Kwishyura / Payment", safeMomo],
    ["Reference", safeRegNumber],
  ];
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid #E2E8F0;color:#4A5A6A;font-size:13px;vertical-align:top;width:44%;">${escapeHtml(label)}</td><td style="padding:8px 0;border-bottom:1px solid #E2E8F0;color:#14202B;font-size:14px;font-weight:600;vertical-align:top;">${value}</td></tr>`,
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="rw">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#F7F9FB;font-family:Arial,Helvetica,sans-serif;color:#14202B;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F9FB;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
<tr><td style="background:#0A4F80;padding:20px 24px;color:#FFFFFF;">
<p style="margin:0;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#BFE4FF;">RTGroup &middot; HSW-2027</p>
<h1 style="margin:8px 0 0;font-size:20px;line-height:1.35;color:#FFFFFF;">Urakoze guhitamo kwiyandikisha muri ${safeProgram}</h1>
</td></tr>
<tr><td style="padding:24px;">
<p style="margin:0 0 12px;font-size:15px;line-height:1.65;">${safeFullName ? `Muraho <strong>${safeFullName}</strong>,` : "Muraho,"}</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#14202B;">Urakoze guhitamo kwiyandikisha muri <strong>${safeProgram}</strong>. Ubusabe bwawe bwakiriwe kandi buri mu <strong>Itegereje kwishyura / Awaiting payment</strong>. Komeza wishyure hanyuma wohereze icyemezo cy'ubwishyu.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">${rowsHtml}</table>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px;"><tr><td style="border-radius:8px;background:#0A4F80;"><a href="${safePaymentUrl}" style="display:inline-block;padding:13px 20px;color:#FFFFFF;font-size:14px;font-weight:700;text-decoration:none;">Ohereza icyemezo cy'ubwishyu / Upload payment proof</a></td></tr></table>
<p style="margin:0 0 8px;font-size:14px;line-height:1.65;">Reba status yawe: <a href="${safeStatusUrl}" style="color:#0A4F80;font-weight:600;">${safeStatusUrl}</a></p>
<p style="margin:0 0 18px;font-size:13px;line-height:1.65;color:#4A5A6A;">Nyuma yo kohereza icyemezo cy'ubwishyu, abayobozi ba RTGroup bazagenzura ubwishyu bwawe bakanemeza iyandikishwa. Uzamenyeshwa kuri nimero yawe.</p>
<hr style="border:0;border-top:1px solid #E2E8F0;margin:0 0 18px;" />
<p style="margin:0 0 8px;font-size:15px;line-height:1.65;">${safeFullName ? `Hello <strong>${safeFullName}</strong>,` : "Hello,"}</p>
<p style="margin:0 0 12px;font-size:14px;line-height:1.65;color:#14202B;"><strong>Thank you for choosing to register for ${safeProgram}.</strong> Your registration was received and is awaiting payment. Pay via ${escapeHtml(momoEn)} using <strong>${safeRegNumber}</strong> as reference, then upload your payment proof at <a href="${safePaymentUrl}" style="color:#0A4F80;font-weight:600;">${safePaymentUrl}</a>.</p>
<p style="margin:0 0 12px;font-size:13px;line-height:1.65;color:#4A5A6A;">After you upload your proof, RTGroup admins will verify your payment and confirm your registration. You will be notified by SMS and email. Check your status at <a href="${safeStatusUrl}" style="color:#0A4F80;font-weight:600;">${safeStatusUrl}</a>.</p>
<p style="margin:0;font-size:12px;line-height:1.6;color:#5B6B7B;">${escapeHtml(EVENT.name)} &middot; ${escapeHtml(EVENT.location)}<br />${escapeHtml(EVENT.tagline)}</p>
</td></tr>
</table>
</td></tr></table>
</body>
</html>`;

  return {
    template: "registration_received",
    body,
    subject,
    text,
    html,
  };
}

/** SMS-only wrapper around the shared registration confirmation message. */
export function registrationReceivedSms(input: RegistrationReceivedInput): SmsTemplate {
  const message = registrationReceivedMessage(input);
  return { template: message.template, body: message.body };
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
