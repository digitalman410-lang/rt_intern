import { z } from "zod";

import {
  DEPARTMENT_IDS,
  FIELD_MAX_LENGTH,
  GENDER_VALUES,
  LEVELS,
  MAX_FORM_STEP,
  PAYMENT_CHOICES,
  RESUME_CODE_LENGTH,
  TRANSACTION_ID_MAX_LENGTH,
  TRANSACTION_ID_MIN_LENGTH,
  YES_NO_VALUES,
  getDepartment,
  isDepartmentId,
  type DepartmentId,
} from "./constants";
import type { FormValues } from "./form-defaults";
import { isValidPhone, normalizePhone } from "./phone";

export {
  emptyFormValues,
  formHasAnyData,
  type FormValues,
} from "./form-defaults";

/* ── Bilingual validation messages ───────────────────────────────────────── */

export const MSG = {
  required: "Kirasabwa / Required",
  requiredMin: (min: number) =>
    `Kirasabwa, nibura inyuguti ${min} / Required, at least ${min} characters`,
  tooLong: (max: number) => `Ntarenga inyuguti ${max} / Maximum ${max} characters`,
  choose: "Hitamo kimwe / Choose an option",
  email: "Imeri ntari yo / Enter a valid email address",
  phone: "Inomero ntari yo. Koresha 07XXXXXXXX / Enter a valid Rwandan number",
  dob: "Itariki ntari yo / Enter a valid date of birth",
  dobFuture: "Itariki y'amavuko ntishobora kuba iri mu gihe kizaza / Date of birth cannot be in the future",
  dobRange: "Reba itariki y'amavuko / Check the date of birth",
  academicYear: "Hitamo umwaka w'amashuri / Choose an academic year (e.g. 2026-2027)",
  secondMustDiffer:
    "Ihitamo cya kabiri kigomba gutandukana n'icya mbere / Second choice must differ from the first choice",
  projectsRequired:
    "Sobanura nibura muri rusobe make / Briefly describe the project(s) you have done",
  signatureMismatch:
    "Umukono ugomba guhura n'amazina yose wanditse / Signature must match your full name",
  declarationRequired:
    "Ugomba kwemera iyi ndahiro / You must accept the declaration",
  smsRequired: "Ugomba kwemera guhabwa amakuru kuri SMS / SMS consent is required",
  invalidValue: "Agaciro ntikemewe / Invalid value",
  resumeCode: `Kode igomba kuba imibare ${RESUME_CODE_LENGTH} / Code must be ${RESUME_CODE_LENGTH} digits`,
  transactionId: "Andika nimero y'ubwishyu (Transaction ID) / Enter the MoMo transaction ID",
  transactionIdLength: `Nimero y'ubwishyu igomba kuba inyuguti ${TRANSACTION_ID_MIN_LENGTH}–${TRANSACTION_ID_MAX_LENGTH} / Transaction ID must be ${TRANSACTION_ID_MIN_LENGTH}–${TRANSACTION_ID_MAX_LENGTH} characters`,
  transactionIdInvalid:
    "Nimero y'ubwishyu irimo inyuguti zitemewe / Transaction ID contains invalid characters",
  transactionIdDuplicate:
    "Iyi nimero y'ubwishyu yamaze gukoreshwa / This transaction ID has already been used",
  proofRequired: "Ohereza ifoto cyangwa PDF y'icyemezo cy'ubwishyu / Upload a photo or PDF of your payment proof",
  proofTooLarge: "Fayilo ni nini cyane (max 2 MB) / File is too large (max 2 MB)",
  proofType:
    "Emeza gusa JPG, PNG cyangwa PDF / Only JPG, PNG or PDF files are accepted",
  proofEmpty: "Fayilo irandikwamo nta kintu / The selected file is empty",
  lookupNotFound: "Nta yandikishwa ibonetse kuri iyi nimero na telefone / No registration found for that number and phone",
  lookupRateLimited: "Abasabye ari benshi. Ongera ugerageze nyuma / Too many attempts. Try again later",
  networkError: "Ntibishoboka kugera kuri seriveri. Ongera ugerageze / Could not reach the server. Please try again",
  submitError: "Ntitwishoboye kohereza ifishi. Ongera ugerageze / We could not submit your registration. Please try again",
} as const;

/* ── Reusable field builders ─────────────────────────────────────────────── */

function text(min: number, max: number) {
  return z
    .string({ error: MSG.required })
    .trim()
    .min(min, min <= 1 ? MSG.required : MSG.requiredMin(min))
    .max(max, MSG.tooLong(max));
}

/**
 * Enum-like field for string options.
 * Unlike `z.enum`, a bad value produces a continuable custom issue instead of
 * an aborted `invalid_value` issue, so the form-level superRefine (which
 * checks cross-field rules such as the declaration and signature) still runs
 * and all errors are shown together on partial input.
 */
function choice<T extends string>(values: readonly T[], message: string) {
  return z
    .string({ error: message })
    .refine((value) => (values as readonly string[]).includes(value), message) as unknown as z.ZodType<
    T,
    T
  >;
}

const phoneField = z
  .string({ error: MSG.required })
  .trim()
  .min(1, MSG.required)
  .max(FIELD_MAX_LENGTH.phone, MSG.tooLong(FIELD_MAX_LENGTH.phone))
  .refine(isValidPhone, MSG.phone);

const emailField = z
  .string({ error: MSG.required })
  .trim()
  .min(1, MSG.required)
  .pipe(z.email(MSG.email));

function todayIsoDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

const dateOfBirthField = z
  .string({ error: MSG.required })
  .trim()
  .min(1, MSG.required)
  .pipe(z.iso.date(MSG.dob))
  .refine((value) => value <= todayIsoDate(), MSG.dobFuture)
  .refine((value) => value >= "1940-01-01", MSG.dobRange);

/* ── Registration form (all 5 steps) ─────────────────────────────────────── */

export const formFields = {
  // Step 1 — Student
  fullName: text(2, FIELD_MAX_LENGTH.fullName),
  dateOfBirth: dateOfBirthField,
  gender: choice(GENDER_VALUES, MSG.choose),
  phone: phoneField,
  parentGuardianName: text(2, FIELD_MAX_LENGTH.parentGuardianName),
  parentGuardianPhone: phoneField,
  whatsappSameAsPhone: z.boolean({ error: MSG.invalidValue }),
  whatsapp: z
    .string({ error: MSG.phone })
    .trim()
    .max(FIELD_MAX_LENGTH.whatsapp, MSG.tooLong(FIELD_MAX_LENGTH.whatsapp)),
  email: emailField,
  residence: text(2, FIELD_MAX_LENGTH.residence),

  // Step 2 — Academic
  schoolName: text(2, FIELD_MAX_LENGTH.schoolName),
  level: choice(LEVELS, MSG.choose),
  option: text(2, FIELD_MAX_LENGTH.option),
  academicYear: z
    .string({ error: MSG.academicYear })
    .trim()
    .regex(/^\d{4}-\d{4}$/, MSG.academicYear),
  supervisorName: text(2, FIELD_MAX_LENGTH.supervisorName),
  supervisorPhone: phoneField,

  // Step 3 — RTGroup department
  preferredDepartment: choice(DEPARTMENT_IDS, MSG.choose),
  secondDepartment: z
    .string({ error: MSG.choose })
    .refine(
      (value) => value === "" || isDepartmentId(value),
      MSG.choose,
    ) as unknown as z.ZodType<DepartmentId | "", DepartmentId | "">,

  // Step 4 — Practical skills
  hasProjects: choice(YES_NO_VALUES, MSG.choose),
  projectsDescription: z
    .string({ error: MSG.required })
    .trim()
    .max(FIELD_MAX_LENGTH.projectsDescription, MSG.tooLong(FIELD_MAX_LENGTH.projectsDescription)),
  currentSkills: text(3, FIELD_MAX_LENGTH.currentSkills),
  hasInternship: choice(YES_NO_VALUES, MSG.choose),
  desiredSkills: text(3, FIELD_MAX_LENGTH.desiredSkills),
  motivation: text(3, FIELD_MAX_LENGTH.motivation),
  readyForPractical: choice(YES_NO_VALUES, MSG.choose),

  // Step 5 — Declaration & review
  declarationAccepted: z.boolean({ error: MSG.declarationRequired }),
  signature: text(2, FIELD_MAX_LENGTH.signature),
  smsConsent: z.boolean({ error: MSG.smsRequired }),
  paymentChoice: choice(PAYMENT_CHOICES, MSG.choose),
};

function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export const formSchema = z.object(formFields).superRefine((values, ctx) => {
  if (!values.whatsappSameAsPhone) {
    if (values.whatsapp.trim() === "") {
      ctx.addIssue({ code: "custom", path: ["whatsapp"], message: MSG.required });
    } else if (!isValidPhone(values.whatsapp)) {
      ctx.addIssue({ code: "custom", path: ["whatsapp"], message: MSG.phone });
    }
  }

  if (values.secondDepartment !== "" && values.secondDepartment === values.preferredDepartment) {
    ctx.addIssue({
      code: "custom",
      path: ["secondDepartment"],
      message: MSG.secondMustDiffer,
    });
  }

  if (values.hasProjects === "YEGO" && values.projectsDescription.trim().length < 5) {
    ctx.addIssue({
      code: "custom",
      path: ["projectsDescription"],
      message: MSG.projectsRequired,
    });
  }

  if (values.declarationAccepted !== true) {
    ctx.addIssue({
      code: "custom",
      path: ["declarationAccepted"],
      message: MSG.declarationRequired,
    });
  }

  if (values.smsConsent !== true) {
    ctx.addIssue({
      code: "custom",
      path: ["smsConsent"],
      message: MSG.smsRequired,
    });
  }

  if (
    values.fullName.trim() !== "" &&
    collapseSpaces(values.signature).toLowerCase() !==
      collapseSpaces(values.fullName).toLowerCase()
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["signature"],
      message: MSG.signatureMismatch,
    });
  }
});

/** Canonical form data validated by `formSchema` (same shape as FormValues). */
export type RegistrationFormData = FormValues;

/** Ordered field names per step — used for step validation and review sections. */
export const STEP_FIELDS = {
  1: [
    "fullName",
    "dateOfBirth",
    "gender",
    "phone",
    "parentGuardianName",
    "parentGuardianPhone",
    "whatsappSameAsPhone",
    "whatsapp",
    "email",
    "residence",
  ],
  2: [
    "schoolName",
    "level",
    "option",
    "academicYear",
    "supervisorName",
    "supervisorPhone",
  ],
  3: ["preferredDepartment", "secondDepartment"],
  4: [
    "hasProjects",
    "projectsDescription",
    "currentSkills",
    "hasInternship",
    "desiredSkills",
    "motivation",
    "readyForPractical",
  ],
  5: ["declarationAccepted", "signature", "smsConsent", "paymentChoice"],
} as const satisfies Record<number, readonly (keyof FormValues)[]>;

export type FormStep = keyof typeof STEP_FIELDS;
export const FORM_STEPS: readonly FormStep[] = [1, 2, 3, 4, 5];

/**
 * Canonical stored form (server-side): trimmed strings, phones in +250 format,
 * WhatsApp mirrored when "same as phone" is checked, projects text cleared when
 * the student answered Oya, email lower-cased.
 */
export function normalizeFormValues(values: FormValues): RegistrationFormData {
  const phone = normalizePhone(values.phone) ?? values.phone.trim();
  const whatsapp = values.whatsappSameAsPhone
    ? phone
    : (normalizePhone(values.whatsapp) ?? values.whatsapp.trim());

  return {
    ...values,
    fullName: collapseSpaces(values.fullName),
    phone,
    whatsapp,
    email: values.email.trim().toLowerCase(),
    supervisorPhone: normalizePhone(values.supervisorPhone) ?? values.supervisorPhone.trim(),
    parentGuardianName: collapseSpaces(values.parentGuardianName),
    parentGuardianPhone: normalizePhone(values.parentGuardianPhone) ?? values.parentGuardianPhone.trim(),
    paymentChoice: "PAY_NOW",
    signature: collapseSpaces(values.signature),
    projectsDescription:
      values.hasProjects === "YEGO" ? values.projectsDescription.trim() : "",
  };
}

/** Validate raw values (e.g. a submitted payload) and return the canonical form. */
export function parseSubmission(input: unknown):
  | { success: true; data: RegistrationFormData }
  | { success: false; error: z.ZodError } {
  const parsed = formSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error };
  return { success: true, data: normalizeFormValues(parsed.data) };
}

/* ── Draft sync ──────────────────────────────────────────────────────────── */

const draftOptionalText = (max: number) =>
  z.string().max(max).optional().catch(undefined);
const draftOptionalBoolean = z.boolean().optional().catch(undefined);

/**
 * Loose schema for in-progress drafts: incomplete or half-typed values are fine,
 * unknown keys are rejected and oversized/invalid values are dropped instead of
 * failing the whole sync. The final submission is always validated by `formSchema`.
 */
export const draftDataSchema = z
  .object({
    fullName: draftOptionalText(FIELD_MAX_LENGTH.fullName),
    dateOfBirth: draftOptionalText(FIELD_MAX_LENGTH.dateOfBirth),
    gender: draftOptionalText(FIELD_MAX_LENGTH.gender),
    phone: draftOptionalText(FIELD_MAX_LENGTH.phone),
    parentGuardianName: draftOptionalText(FIELD_MAX_LENGTH.parentGuardianName),
    parentGuardianPhone: draftOptionalText(FIELD_MAX_LENGTH.parentGuardianPhone),
    whatsappSameAsPhone: draftOptionalBoolean,
    whatsapp: draftOptionalText(FIELD_MAX_LENGTH.whatsapp),
    email: draftOptionalText(FIELD_MAX_LENGTH.email),
    residence: draftOptionalText(FIELD_MAX_LENGTH.residence),
    schoolName: draftOptionalText(FIELD_MAX_LENGTH.schoolName),
    level: draftOptionalText(FIELD_MAX_LENGTH.level),
    option: draftOptionalText(FIELD_MAX_LENGTH.option),
    academicYear: draftOptionalText(FIELD_MAX_LENGTH.academicYear),
    supervisorName: draftOptionalText(FIELD_MAX_LENGTH.supervisorName),
    supervisorPhone: draftOptionalText(FIELD_MAX_LENGTH.supervisorPhone),
    preferredDepartment: draftOptionalText(FIELD_MAX_LENGTH.preferredDepartment),
    secondDepartment: draftOptionalText(FIELD_MAX_LENGTH.secondDepartment),
    hasProjects: draftOptionalText(FIELD_MAX_LENGTH.hasProjects),
    projectsDescription: draftOptionalText(FIELD_MAX_LENGTH.projectsDescription),
    currentSkills: draftOptionalText(FIELD_MAX_LENGTH.currentSkills),
    hasInternship: draftOptionalText(FIELD_MAX_LENGTH.hasInternship),
    desiredSkills: draftOptionalText(FIELD_MAX_LENGTH.desiredSkills),
    motivation: draftOptionalText(FIELD_MAX_LENGTH.motivation),
    readyForPractical: draftOptionalText(FIELD_MAX_LENGTH.readyForPractical),
    declarationAccepted: draftOptionalBoolean,
    signature: draftOptionalText(FIELD_MAX_LENGTH.signature),
    smsConsent: draftOptionalBoolean,
    paymentChoice: draftOptionalText(FIELD_MAX_LENGTH.paymentChoice),
  })
  .strict();

export type DraftData = z.infer<typeof draftDataSchema>;

export const draftSyncSchema = z.object({
  data: draftDataSchema,
  currentStep: z.number().int().min(1).max(MAX_FORM_STEP),
  version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type DraftSyncInput = z.infer<typeof draftSyncSchema>;

export const stepNumberSchema = z.number().int().min(1).max(MAX_FORM_STEP);

/* ── Resume by phone + SMS code ──────────────────────────────────────────── */

const resumePhoneField = z
  .string({ error: MSG.required })
  .trim()
  .min(1, MSG.required)
  .refine(isValidPhone, MSG.phone);

export const resumeRequestSchema = z.object({
  phone: resumePhoneField,
});

export const resumeVerifySchema = z.object({
  phone: resumePhoneField,
  code: z
    .string({ error: MSG.resumeCode })
    .trim()
    .regex(new RegExp(`^\\d{${RESUME_CODE_LENGTH}}$`), MSG.resumeCode),
});

/* ── Registration lookup, payment proof ──────────────────────────────────── */

export const registrationLookupSchema = z.object({
  regNumber: z
    .string({ error: MSG.required })
    .trim()
    .min(1, MSG.required)
    .max(40, MSG.tooLong(40)),
  phone: resumePhoneField,
});

export const transactionIdSchema = z
  .string({ error: MSG.transactionId })
  .trim()
  .min(TRANSACTION_ID_MIN_LENGTH, MSG.transactionIdLength)
  .max(TRANSACTION_ID_MAX_LENGTH, MSG.transactionIdLength)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/, MSG.transactionIdInvalid);

/* ── Small shared helpers ────────────────────────────────────────────────── */

/** First error message per field path, convenient for API responses and forms. */
export function fieldErrorsFromZod(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_form";
    if (!(key in errors)) errors[key] = issue.message;
  }
  return errors;
}

/** Human-readable department name(s) for SMS / admin views. */
export function departmentName(id: string | undefined | null): string {
  return getDepartment(id)?.name ?? "";
}

export { isDepartmentId };
