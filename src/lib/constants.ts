/**
 * Shared, framework-agnostic constants for the HSW-2027 registration system.
 * Safe to import from both client and server code.
 */

export const EVENT = {
  code: "HSW-2027",
  name: "HSW-2027 Hands-on Skills Workshop",
  organizer: "Ruzima Technology Group",
  organizerShort: "RTGroup",
  tagline: "In technology we hatch",
  eventLine: "Learn by Doing. Build Skills. Become Industry Ready.",
  location: "Kimironko, Gasabo, Kigali",
  feeRwf: 31_000,
  currency: "RWF",
  pageTitle: "IFISHI YO KWANDIKISHA ABANYESHURI / STUDENT REGISTRATION FORM",
} as const;

export const REGISTRATION_PREFIX = EVENT.code;
export const FEE_RWF = EVENT.feeRwf;

/* ── Form & draft rules ──────────────────────────────────────────────────── */

export const MAX_FORM_STEP = 5;
export const DRAFT_TTL_DAYS = 60;
export const DRAFT_TTL_MS = DRAFT_TTL_DAYS * 24 * 60 * 60 * 1000;
/** Debounce for writing the in-progress form to localStorage. */
export const DRAFT_LOCAL_DEBOUNCE_MS = 500;
/** Idle time before syncing the draft to the server (Phase 4). */
export const DRAFT_SYNC_IDLE_MS = 3000;

export const DRAFT_COOKIE = "hsw_draft";
export const DRAFT_COOKIE_MAX_AGE_SECONDS = DRAFT_TTL_DAYS * 24 * 60 * 60;

export const ADMIN_SESSION_COOKIE = "hsw_admin_session";
export const ADMIN_SESSION_TTL_HOURS = 12;
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const ADMIN_LOGIN_IP_LIMIT = 20;
export const ADMIN_LOGIN_IP_WINDOW_MS = 15 * 60 * 1000;
export const ADMIN_LOGIN_ACCOUNT_LIMIT = 8;
export const ADMIN_LOGIN_ACCOUNT_WINDOW_MS = 15 * 60 * 1000;
export const ADMIN_DEFAULT_PAGE_SIZE = 10;
export const ADMIN_MAX_PAGE_SIZE = 50;
export const ADMIN_EXPORT_MAX_ROWS = 10_000;
export const ADMIN_REASON_MIN_LENGTH = 3;
export const ADMIN_REASON_MAX_LENGTH = 500;
export const ADMIN_TEXT_MAX_LENGTH = 120;

export const RESUME_CODE_LENGTH = 6;
export const RESUME_CODE_TTL_MINUTES = 10;
export const RESUME_CODE_MAX_ATTEMPTS = 5;
export const RESUME_CODE_RESEND_COOLDOWN_SECONDS = 60;
export const RESUME_CODE_MAX_SENDS_PER_HOUR = 5;
/** Per-IP limits for the resume endpoints (fixed window, shared across instances). */
export const RESUME_IP_REQUEST_LIMIT = 20;
export const RESUME_IP_REQUEST_WINDOW_MS = 15 * 60 * 1000;
export const RESUME_IP_VERIFY_LIMIT = 40;
export const RESUME_IP_VERIFY_WINDOW_MS = 15 * 60 * 1000;

export const PROOF_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const PROOF_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "application/pdf",
] as const;
export type ProofMimeType = (typeof PROOF_ALLOWED_MIME_TYPES)[number];
export const PROOF_BUCKET_NAME = "proofs";
export const PROOF_FILE_INPUT_ACCEPT = ".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf";

/** Registration access cookie (signed with SESSION_SECRET; grants owner access). */
export const REGISTRATION_COOKIE = "hsw_reg";
export const REGISTRATION_COOKIE_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;

export const TRANSACTION_ID_MIN_LENGTH = 4;
export const TRANSACTION_ID_MAX_LENGTH = 64;

/** Fixed-window limits for the public registration/payment endpoints. */
export const SUBMIT_IP_LIMIT = 60;
export const SUBMIT_IP_WINDOW_MS = 60 * 60 * 1000;
export const STATUS_LOOKUP_IP_LIMIT = 30;
export const STATUS_LOOKUP_IP_WINDOW_MS = 15 * 60 * 1000;
export const PROOF_IP_LIMIT = 40;
export const PROOF_IP_WINDOW_MS = 60 * 60 * 1000;

/* ── Statuses ────────────────────────────────────────────────────────────── */

export const REGISTRATION_STATUSES = [
  "DRAFT",
  "AWAITING_PAYMENT",
  "PAYMENT_SUBMITTED",
  "APPROVED",
  "REJECTED",
] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

/** Statuses stored on a submitted registration (drafts live in their own collection). */
export const SUBMITTED_STATUSES = [
  "AWAITING_PAYMENT",
  "PAYMENT_SUBMITTED",
  "APPROVED",
  "REJECTED",
] as const;
export type SubmittedStatus = (typeof SUBMITTED_STATUSES)[number];

export const STATUS_LABELS: Record<
  RegistrationStatus,
  { rw: string; en: string }
> = {
  DRAFT: { rw: "Itarangiye", en: "Draft" },
  AWAITING_PAYMENT: { rw: "Itegereje kwishyura", en: "Awaiting payment" },
  PAYMENT_SUBMITTED: { rw: "Icyemezo cy'ubwishyu cyatanzwe", en: "Payment submitted" },
  APPROVED: { rw: "Yemejwe", en: "Approved" },
  REJECTED: { rw: "Yanzwe", en: "Rejected" },
};

/** Allowed status transitions for a submitted registration. */
export const ALLOWED_TRANSITIONS: Record<SubmittedStatus, readonly SubmittedStatus[]> = {
  AWAITING_PAYMENT: ["PAYMENT_SUBMITTED", "REJECTED"],
  PAYMENT_SUBMITTED: ["APPROVED", "AWAITING_PAYMENT", "REJECTED"],
  APPROVED: [],
  REJECTED: [],
};

/* ── Form options ────────────────────────────────────────────────────────── */

export const GENDER_VALUES = ["GABO", "GORE"] as const;
export type Gender = (typeof GENDER_VALUES)[number];
export const GENDER_OPTIONS: ReadonlyArray<{ value: Gender; rw: string; en: string }> = [
  { value: "GABO", rw: "Gabo", en: "Male" },
  { value: "GORE", rw: "Gore", en: "Female" },
];

export const LEVELS = ["L4", "L5"] as const;
export type Level = (typeof LEVELS)[number];

export const YES_NO_VALUES = ["YEGO", "OYA"] as const;
export type YesNo = (typeof YES_NO_VALUES)[number];
export const YES_NO_OPTIONS: ReadonlyArray<{ value: YesNo; rw: string; en: string }> = [
  { value: "YEGO", rw: "Yego", en: "Yes" },
  { value: "OYA", rw: "Oya", en: "No" },
];

export const PAYMENT_CHOICES = ["PAY_NOW", "PAY_LATER"] as const;
export type PaymentChoice = (typeof PAYMENT_CHOICES)[number];

export const PAYMENT_METHODS = ["MOMO"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const DEPARTMENTS = [
  {
    id: "computer-systems",
    name: "Computer Systems & Architecture",
    description:
      "Computer Repair, Hardware, Operating Systems & Troubleshooting",
  },
  {
    id: "networking",
    name: "Networking & Internet Technology",
    description: "LAN, Wi-Fi, Router Configuration, Network Security & CCTV",
  },
  {
    id: "electronics",
    name: "Electronics & Telecommunication",
    description: "Electronics Repair, Embedded Systems, Arduino, ESP32 & IoT",
  },
  {
    id: "software-development",
    name: "Software Development",
    description:
      "Programming, Web Development, Database & Application Development",
  },
  {
    id: "multimedia",
    name: "Multimedia & Production",
    description:
      "Photography, Videography, Video Editing, Graphic Design & Live Streaming",
  },
] as const;

export type Department = (typeof DEPARTMENTS)[number];
export type DepartmentId = Department["id"];
export const DEPARTMENT_IDS = DEPARTMENTS.map(
  (department) => department.id,
) as [DepartmentId, ...DepartmentId[]];

export function isDepartmentId(value: unknown): value is DepartmentId {
  return (
    typeof value === "string" &&
    (DEPARTMENT_IDS as readonly string[]).includes(value)
  );
}

export function getDepartment(id: string | null | undefined): Department | undefined {
  if (!id) return undefined;
  return DEPARTMENTS.find((department) => department.id === id);
}

/** Academic year options (e.g. "2026-2027") around the current year. */
export function getAcademicYearOptions(now: Date = new Date()): string[] {
  const year = now.getFullYear();
  return [`${year - 1}-${year}`, `${year}-${year + 1}`, `${year + 1}-${year + 2}`];
}

/** Input length limits (characters) shared by client inputs, Zod and drafts. */
export const FIELD_MAX_LENGTH = {
  fullName: 120,
  dateOfBirth: 10,
  gender: 16,
  phone: 24,
  whatsapp: 24,
  email: 254,
  residence: 160,
  schoolName: 160,
  level: 8,
  option: 160,
  academicYear: 24,
  supervisorName: 120,
  supervisorPhone: 24,
  parentGuardianName: 120,
  parentGuardianPhone: 24,
  preferredDepartment: 40,
  secondDepartment: 40,
  hasProjects: 8,
  projectsDescription: 1000,
  currentSkills: 1000,
  hasInternship: 8,
  desiredSkills: 1000,
  motivation: 1000,
  readyForPractical: 8,
  signature: 120,
  paymentChoice: 16,
} as const;

export function formatRwf(amount: number): string {
  return `${new Intl.NumberFormat("en-US").format(amount)} RWF`;
}
