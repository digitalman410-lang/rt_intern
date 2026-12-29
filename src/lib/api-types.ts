import type {
  DepartmentId,
  PaymentChoice,
  PaymentMethod,
  ProofMimeType,
  SubmittedStatus,
} from "./constants";
import type { DraftData, RegistrationFormData } from "./schemas";

/**
 * Shared request/response shapes for the draft + resume API. Type-only module:
 * safe to import from client components (no runtime code, no server imports).
 */

export interface DraftSnapshot {
  data: DraftData;
  currentStep: number;
  version: number;
  /** ISO timestamp (client-authoritative; newest wins on sync). */
  updatedAt: string;
}

export interface DraftGetResponse {
  ok: true;
  draft: DraftSnapshot | null;
}

export interface DraftPutResponse {
  ok: true;
  draft: DraftSnapshot;
  /** True when the server accepted the submitted snapshot. */
  applied: boolean;
  /** Which side holds the winning draft after this request. */
  source: "client" | "server";
}

export interface ApiErrorBody {
  ok: false;
  error: string;
  message?: string;
  fieldErrors?: Record<string, string>;
  retryAfterSeconds?: number;
  attemptsRemaining?: number;
  missing?: string[];
}

export interface ResumeRequestBody {
  phone: string;
}

export interface ResumeRequestResponse {
  ok: true;
  maskedPhone: string;
  expiresInMinutes: number;
  cooldownSeconds: number;
  remainingSends: number;
}

export interface ResumeVerifyBody {
  phone: string;
  code: string;
}

export interface ResumeVerifyResponse {
  ok: true;
  draft: DraftSnapshot;
}

/* ── Submitted registrations, status & payment ───────────────────────────── */

export interface RegistrationPaymentSnapshot {
  method: PaymentMethod;
  transactionId?: string;
  submittedAt?: string;
  proof?: {
    filename: string;
    contentType: ProofMimeType;
    size: number;
    uploadedAt: string;
  };
  rejectionReason?: string;
}

export interface RegistrationStatusEntry {
  status: SubmittedStatus;
  at: string;
  byName?: string;
  reason?: string;
}

/** Owner-facing view of a submitted registration (no internal ids/hashes). */
export interface RegistrationSnapshot {
  regNumber: string;
  status: SubmittedStatus;
  feeRwf: number;
  currency: string;
  form: RegistrationFormData;
  payment: RegistrationPaymentSnapshot;
  paymentVerified: boolean;
  departmentAssigned?: DepartmentId;
  representative?: string;
  adminSignature?: string;
  statusHistory: RegistrationStatusEntry[];
  submittedAt: string;
  approvedAt?: string;
  rejectedAt?: string;
  rejectionReason?: string;
}

export interface RegistrationResponse {
  ok: true;
  registration: RegistrationSnapshot;
}

export interface RegistrationSubmitResponse {
  ok: true;
  registration: RegistrationSnapshot;
  nextPath: string;
}

export interface RegistrationLookupBody {
  regNumber: string;
  phone: string;
}

/* ── Admin (private area) ────────────────────────────────────────────────── */

export interface AdminInfo {
  name: string;
  email: string;
}

export interface AdminSessionResponse {
  ok: true;
  admin: AdminInfo;
}

export interface AdminStats {
  total: number;
  byStatus: Record<SubmittedStatus, number>;
  paymentVerified: number;
  proofRejected: number;
  proofSubmitted: number;
}

export interface AdminStatsResponse {
  ok: true;
  stats: AdminStats;
}

export interface AdminRegistrationListItem {
  regNumber: string;
  fullName: string;
  phone: string;
  email: string;
  schoolName: string;
  level: string;
  option: string;
  status: SubmittedStatus;
  paymentVerified: boolean;
  feeRwf: number;
  paymentChoice: PaymentChoice;
  preferredDepartment: DepartmentId;
  secondDepartment?: DepartmentId;
  departmentAssigned?: DepartmentId;
  transactionId?: string;
  paymentSubmissionCount: number;
  proofSubmitted: boolean;
  proofRejected: boolean;
  proofSubmittedAt?: string;
  submittedAt: string;
  rejectionReason?: string;
}

export interface AdminProofInfo {
  fileId: string;
  filename: string;
  contentType: ProofMimeType;
  size: number;
  sha256: string;
  uploadedAt: string;
}

export interface AdminPaymentInfo {
  method: PaymentMethod;
  transactionId?: string;
  paidAt?: string;
  submittedAt?: string;
  proof?: AdminProofInfo;
  rejectionReason?: string;
  rejectedAt?: string;
  rejectedByName?: string;
  verifiedAt?: string;
  verifiedByName?: string;
  submissions: number;
}

export interface AdminAuditEntry {
  id: string;
  action: string;
  actorName: string;
  summary: string;
  createdAt: string;
}

export interface AdminRegistrationDetail {
  regNumber: string;
  status: SubmittedStatus;
  feeRwf: number;
  currency: string;
  form: RegistrationFormData;
  payment: AdminPaymentInfo;
  paymentVerified: boolean;
  departmentAssigned?: DepartmentId;
  representative?: string;
  adminSignature?: string;
  statusHistory: RegistrationStatusEntry[];
  submittedAt: string;
  approvedAt?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  updatedAt?: string;
  auditTrail: AdminAuditEntry[];
}

export interface AdminRegistrationListResponse {
  ok: true;
  items: AdminRegistrationListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface AdminRegistrationDetailResponse {
  ok: true;
  registration: AdminRegistrationDetail;
}

export type AdminNotificationType = "NEW_REGISTRATION" | "PAYMENT_SUBMITTED";

export interface AdminNotificationEvent {
  id: string;
  type: AdminNotificationType;
  regNumber: string;
  fullName: string;
  createdAt: string;
  feeRwf?: number;
  transactionId?: string;
}

export interface AdminNotificationsResponse {
  ok: true;
  events: AdminNotificationEvent[];
}

export interface AdminSmsResult {
  status: "MOCK" | "SENT" | "FAILED" | "SKIPPED";
  provider: "mock" | "pindo";
  template: string;
  error?: string;
}

export interface AdminSmsActionResponse {
  ok: true;
  sms: AdminSmsResult;
}

export interface AdminLogoutResponse {
  ok: true;
}

export interface AdminMutationErrorBody extends ApiErrorBody {
  fieldErrors?: Record<string, string>;
  status?: SubmittedStatus;
}
