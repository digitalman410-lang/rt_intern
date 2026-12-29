import ExcelJS from "exceljs";
import type { QueryFilter } from "mongoose";

import {
  ADMIN_DEFAULT_PAGE_SIZE,
  ADMIN_MAX_PAGE_SIZE,
  STATUS_LABELS,
  SUBMITTED_STATUSES,
  getDepartment,
  isDepartmentId,
  type DepartmentId,
  type SubmittedStatus,
} from "./constants";
import type {
  AdminAuditEntry,
  AdminNotificationEvent,
  AdminPaymentInfo,
  AdminRegistrationDetail,
  AdminRegistrationListItem,
  AdminStats,
  AdminRegistrationListResponse,
} from "./api-types";
import { AdminUser, AuditLog, Registration, type RegistrationDoc } from "./models";
import { normalizePhone } from "./phone";

/**
 * Server-side admin queries, projections and exports (Excel + CSV).
 * Only ever imported by admin API routes (which check the admin session first).
 */

/* ── Query parsing ───────────────────────────────────────────────────────── */

export const ADMIN_PAYMENT_FILTERS = ["verified", "unverified", "proof_rejected"] as const;
export type AdminPaymentFilter = (typeof ADMIN_PAYMENT_FILTERS)[number];

export const ADMIN_SORTS = ["newest", "oldest", "name"] as const;
export type AdminSort = (typeof ADMIN_SORTS)[number];

export interface AdminListQuery {
  q: string;
  status?: SubmittedStatus;
  payment?: AdminPaymentFilter;
  department?: DepartmentId;
  page: number;
  pageSize: number;
  sort: AdminSort;
}

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value >= 1 ? value : fallback;
}

export function parseAdminListQuery(searchParams: URLSearchParams): AdminListQuery {
  const rawStatus = (searchParams.get("status") ?? "").trim().toUpperCase();
  const status = (SUBMITTED_STATUSES as readonly string[]).includes(rawStatus)
    ? (rawStatus as SubmittedStatus)
    : undefined;

  const rawPayment = (searchParams.get("payment") ?? "").trim().toLowerCase();
  const payment = (ADMIN_PAYMENT_FILTERS as readonly string[]).includes(rawPayment)
    ? (rawPayment as AdminPaymentFilter)
    : undefined;

  const rawDepartment = (searchParams.get("department") ?? "").trim();
  const department = isDepartmentId(rawDepartment) ? rawDepartment : undefined;

  const rawSort = (searchParams.get("sort") ?? "").trim().toLowerCase();
  const sort = (ADMIN_SORTS as readonly string[]).includes(rawSort)
    ? (rawSort as AdminSort)
    : "newest";

  const pageSizeRaw = parsePositiveInt(searchParams.get("pageSize"), ADMIN_DEFAULT_PAGE_SIZE);
  const pageSize = Math.min(Math.max(pageSizeRaw, 1), ADMIN_MAX_PAGE_SIZE);

  return {
    q: (searchParams.get("q") ?? "").trim().slice(0, 100),
    ...(status ? { status } : {}),
    ...(payment ? { payment } : {}),
    ...(department ? { department } : {}),
    page: parsePositiveInt(searchParams.get("page"), 1),
    pageSize,
    sort,
  };
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildAdminFilter(query: AdminListQuery): QueryFilter<RegistrationDoc> {
  const clauses: QueryFilter<RegistrationDoc>[] = [];
  const q = query.q.trim();

  if (q) {
    const regex = new RegExp(escapeRegex(q), "i");
    const or: QueryFilter<RegistrationDoc>[] = [
      { regNumber: regex },
      { "form.fullName": regex },
      { "form.phone": regex },
      { "form.email": regex },
      { "form.schoolName": regex },
      { "payment.transactionId": regex },
    ];
    const normalizedPhone = normalizePhone(q);
    if (normalizedPhone) or.push({ "form.phone": normalizedPhone });
    clauses.push({ $or: or });
  }

  if (query.status) clauses.push({ status: query.status });

  if (query.payment === "verified") clauses.push({ paymentVerified: true });
  if (query.payment === "unverified") clauses.push({ paymentVerified: false });
  if (query.payment === "proof_rejected") {
    clauses.push({ "payment.rejectionReason": { $exists: true, $nin: [null, ""] } });
  }

  if (query.department) {
    clauses.push({
      $or: [
        { departmentAssigned: query.department },
        { "form.preferredDepartment": query.department },
      ],
    });
  }

  return clauses.length ? ({ $and: clauses } as QueryFilter<RegistrationDoc>) : {};
}

export function adminSortSpec(sort: AdminSort): Record<string, 1 | -1> {
  switch (sort) {
    case "oldest":
      return { submittedAt: 1, regNumber: 1 };
    case "name":
      return { "form.fullName": 1, regNumber: 1 };
    case "newest":
    default:
      return { submittedAt: -1, regNumber: -1 };
  }
}

/* ── Projections ─────────────────────────────────────────────────────────── */

function iso(value: Date | string | undefined | null): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

type RegistrationLean = RegistrationDoc & { _id: unknown };

export function toAdminListItem(doc: RegistrationLean): AdminRegistrationListItem {
  const form = doc.form;
  const payment = doc.payment ?? { method: "MOMO" as const, submissions: 0 };

  return {
    regNumber: doc.regNumber,
    fullName: form.fullName,
    phone: form.phone,
    email: form.email,
    schoolName: form.schoolName,
    level: form.level,
    option: form.option,
    status: doc.status,
    paymentVerified: Boolean(doc.paymentVerified),
    feeRwf: doc.feeRwf,
    paymentChoice: form.paymentChoice,
    preferredDepartment: form.preferredDepartment as DepartmentId,
    ...(form.secondDepartment
      ? { secondDepartment: form.secondDepartment as DepartmentId }
      : {}),
    ...(doc.departmentAssigned ? { departmentAssigned: doc.departmentAssigned } : {}),
    ...(payment.transactionId ? { transactionId: payment.transactionId } : {}),
    paymentSubmissionCount: payment.submissions ?? 0,
    proofSubmitted: Boolean(payment.proof),
    proofRejected: Boolean(payment.rejectionReason),
    ...(iso(payment.proof?.uploadedAt) ? { proofSubmittedAt: iso(payment.proof?.uploadedAt) } : {}),
    submittedAt: iso(doc.submittedAt) ?? new Date(0).toISOString(),
    ...(doc.rejectionReason ? { rejectionReason: doc.rejectionReason } : {}),
  };
}

export async function getAdminRegistrationDetail(
  regNumber: string,
): Promise<AdminRegistrationDetail | null> {
  const doc = (await Registration.findOne({ regNumber }).lean()) as RegistrationLean | null;
  if (!doc) return null;
  return buildAdminDetail(doc);
}

async function buildAdminDetail(doc: RegistrationLean): Promise<AdminRegistrationDetail> {
  const payment = doc.payment ?? { method: "MOMO" as const, submissions: 0 };
  const proof = payment.proof;

  const adminIds = [payment.verifiedBy, payment.rejectedBy].filter(Boolean);
  const nameById = new Map<string, string>();
  if (adminIds.length > 0) {
    const admins = await AdminUser.find({ _id: { $in: adminIds } })
      .select("name")
      .lean();
    for (const admin of admins) {
      nameById.set(String(admin._id), admin.name);
    }
  }

  const auditDocs = await AuditLog.find({
    entityType: "registration",
    entityId: doc.regNumber,
  })
    .sort({ createdAt: -1 })
    .limit(25)
    .lean();

  const paymentInfo: AdminPaymentInfo = {
    method: payment.method ?? "MOMO",
    ...(payment.transactionId ? { transactionId: payment.transactionId } : {}),
    ...(iso(payment.paidAt) ? { paidAt: iso(payment.paidAt) } : {}),
    ...(iso(payment.submittedAt) ? { submittedAt: iso(payment.submittedAt) } : {}),
    ...(proof
      ? {
          proof: {
            fileId: String(proof.fileId),
            filename: proof.filename,
            contentType: proof.contentType,
            size: proof.size,
            sha256: proof.sha256,
            uploadedAt: iso(proof.uploadedAt) ?? new Date(0).toISOString(),
          },
        }
      : {}),
    ...(payment.rejectionReason ? { rejectionReason: payment.rejectionReason } : {}),
    ...(iso(payment.rejectedAt) ? { rejectedAt: iso(payment.rejectedAt) } : {}),
    ...(payment.rejectedBy && nameById.get(String(payment.rejectedBy))
      ? { rejectedByName: nameById.get(String(payment.rejectedBy)) as string }
      : {}),
    ...(iso(payment.verifiedAt) ? { verifiedAt: iso(payment.verifiedAt) } : {}),
    ...(payment.verifiedBy && nameById.get(String(payment.verifiedBy))
      ? { verifiedByName: nameById.get(String(payment.verifiedBy)) as string }
      : {}),
    submissions: payment.submissions ?? 0,
  };

  const statusHistory = (doc.statusHistory ?? []).map((entry) => ({
    status: entry.status,
    at: iso(entry.at) ?? new Date(0).toISOString(),
    ...(entry.byName ? { byName: entry.byName } : {}),
    ...(entry.reason ? { reason: entry.reason } : {}),
  }));

  const auditTrail: AdminAuditEntry[] = auditDocs.map((entry) => ({
    id: String(entry._id),
    action: entry.action,
    actorName: entry.actorName,
    summary: entry.summary,
    createdAt: iso(entry.createdAt) ?? new Date(0).toISOString(),
  }));

  return {
    regNumber: doc.regNumber,
    status: doc.status,
    feeRwf: doc.feeRwf,
    currency: doc.currency,
    form: doc.form,
    payment: paymentInfo,
    paymentVerified: Boolean(doc.paymentVerified),
    ...(doc.departmentAssigned ? { departmentAssigned: doc.departmentAssigned } : {}),
    ...(doc.representative ? { representative: doc.representative } : {}),
    ...(doc.adminSignature ? { adminSignature: doc.adminSignature } : {}),
    statusHistory,
    submittedAt: iso(doc.submittedAt) ?? new Date(0).toISOString(),
    ...(iso(doc.approvedAt) ? { approvedAt: iso(doc.approvedAt) } : {}),
    ...(iso(doc.rejectedAt) ? { rejectedAt: iso(doc.rejectedAt) } : {}),
    ...(doc.rejectionReason ? { rejectionReason: doc.rejectionReason } : {}),
    ...(iso(doc.updatedAt) ? { updatedAt: iso(doc.updatedAt) } : {}),
    auditTrail,
  };
}

/* ── On-site notification feed ───────────────────────────────────────────── */

/**
 * Recent events used by the admin dashboard's polling notifications: every new
 * registration and every uploaded payment proof (one event per submission).
 * The client tracks seen event IDs and only alerts for events that arrive
 * while the admin area is open.
 */
export async function getAdminNotifications(
  perSourceLimit = 20,
): Promise<AdminNotificationEvent[]> {
  const [newDocsRaw, proofDocsRaw] = await Promise.all([
    Registration.find({})
      .sort({ submittedAt: -1, regNumber: -1 })
      .limit(perSourceLimit)
      .select("regNumber form.fullName submittedAt feeRwf")
      .lean(),
    Registration.find({ "payment.submittedAt": { $type: "date" } })
      .sort({ "payment.submittedAt": -1, regNumber: -1 })
      .limit(perSourceLimit)
      .select("regNumber form.fullName submittedAt feeRwf payment")
      .lean(),
  ]);
  const newDocs = newDocsRaw as RegistrationLean[];
  const proofDocs = proofDocsRaw as RegistrationLean[];

  const events: AdminNotificationEvent[] = [];
  for (const doc of newDocs) {
    events.push({
      id: `new:${doc.regNumber}`,
      type: "NEW_REGISTRATION",
      regNumber: doc.regNumber,
      fullName: doc.form.fullName,
      createdAt: iso(doc.submittedAt) ?? new Date(0).toISOString(),
      feeRwf: doc.feeRwf,
    });
  }
  for (const doc of proofDocs) {
    const payment = doc.payment;
    if (!payment?.submittedAt) continue;
    const submissions = payment.submissions ?? 1;
    events.push({
      id: `proof:${doc.regNumber}:${submissions}`,
      type: "PAYMENT_SUBMITTED",
      regNumber: doc.regNumber,
      fullName: doc.form.fullName,
      createdAt: iso(payment.submittedAt) ?? new Date(0).toISOString(),
      feeRwf: doc.feeRwf,
      ...(payment.transactionId ? { transactionId: payment.transactionId } : {}),
    });
  }

  events.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return events.slice(0, perSourceLimit * 2);
}

/* ── Stats & list ────────────────────────────────────────────────────────── */

export async function getAdminStats(): Promise<AdminStats> {
  const [groups, paymentVerified, proofRejected] = await Promise.all([
    Registration.aggregate<{ _id: SubmittedStatus; count: number }>([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Registration.countDocuments({ paymentVerified: true }),
    Registration.countDocuments({
      "payment.rejectionReason": { $exists: true, $nin: [null, ""] },
    }),
  ]);

  const byStatus: Record<SubmittedStatus, number> = {
    AWAITING_PAYMENT: 0,
    PAYMENT_SUBMITTED: 0,
    APPROVED: 0,
    REJECTED: 0,
  };
  for (const group of groups) {
    if (group._id in byStatus) byStatus[group._id] = group.count;
  }
  const total = Object.values(byStatus).reduce((sum, count) => sum + count, 0);

  const stats: AdminStats = {
    total,
    byStatus,
    paymentVerified,
    proofRejected,
    proofSubmitted: byStatus.PAYMENT_SUBMITTED,
  };
  return stats;
}

export async function listAdminRegistrations(
  query: AdminListQuery,
): Promise<AdminRegistrationListResponse> {
  const filter = buildAdminFilter(query);
  const total = await Registration.countDocuments(filter);
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  // Clamp out-of-range pages (e.g. after a filter change shrinks the result set).
  const page = Math.min(Math.max(1, query.page), totalPages);
  const skip = (page - 1) * query.pageSize;

  const docs = await Registration.find(filter)
    .sort(adminSortSpec(query.sort))
    .skip(skip)
    .limit(query.pageSize)
    .lean();

  return {
    ok: true,
    items: docs.map((doc) => toAdminListItem(doc as RegistrationLean)),
    total,
    page,
    pageSize: query.pageSize,
    totalPages,
  };
}

export async function findAdminExportDocs(
  query: AdminListQuery,
  maxRows: number,
): Promise<RegistrationLean[]> {
  const docs = await Registration.find(buildAdminFilter(query))
    .sort(adminSortSpec(query.sort))
    .limit(maxRows)
    .lean();
  return docs as RegistrationLean[];
}

/* ── Exports (Excel + CSV) ───────────────────────────────────────────────── */

const FORMULA_PREFIX = /^(?:[\s]*[=+\-@]|[\t\r])/;

/**
 * Neutralise spreadsheet formula injection: any text that could be interpreted
 * as a formula (=, +, -, @ — including after leading whitespace, or a leading
 * tab/CR) is prefixed with an apostrophe so Excel/Sheets treat it as text.
 */
export function escapeSpreadsheetText(value: string): string {
  const cleaned = value.replace(/\u0000/g, "");
  return FORMULA_PREFIX.test(cleaned) ? `'${cleaned}` : cleaned;
}

function genderLabel(value: string): string {
  if (value === "GABO") return "Male";
  if (value === "GORE") return "Female";
  return value;
}

function yesNoLabel(value: string): string {
  if (value === "YEGO") return "Yes";
  if (value === "OYA") return "No";
  return value;
}

function paymentChoiceLabel(value: string): string {
  if (value === "PAY_NOW") return "Pay now";
  if (value === "PAY_LATER") return "Pay later";
  return value;
}

type ExportCell = string | number;

interface ExportColumn {
  key: string;
  header: string;
  width: number;
  value: (doc: RegistrationLean) => ExportCell;
}

const EXPORT_COLUMNS: ExportColumn[] = [
  { key: "regNumber", header: "Registration Number", width: 18, value: (d) => d.regNumber },
  { key: "status", header: "Registration Status", width: 18, value: (d) => STATUS_LABELS[d.status]?.en ?? d.status },
  { key: "fullName", header: "Full Name", width: 26, value: (d) => d.form.fullName },
  { key: "dateOfBirth", header: "Date of Birth", width: 14, value: (d) => d.form.dateOfBirth },
  { key: "gender", header: "Gender", width: 10, value: (d) => genderLabel(d.form.gender) },
  { key: "phone", header: "Phone", width: 16, value: (d) => d.form.phone },
  { key: "whatsapp", header: "WhatsApp", width: 16, value: (d) => d.form.whatsapp },
  { key: "email", header: "Email", width: 26, value: (d) => d.form.email },
  { key: "residence", header: "Residence", width: 22, value: (d) => d.form.residence },
  { key: "schoolName", header: "School / Institution", width: 26, value: (d) => d.form.schoolName },
  { key: "level", header: "Level", width: 8, value: (d) => d.form.level },
  { key: "option", header: "Option / Trade", width: 20, value: (d) => d.form.option },
  { key: "academicYear", header: "Academic Year", width: 14, value: (d) => d.form.academicYear },
  { key: "supervisorName", header: "Supervisor Name", width: 22, value: (d) => d.form.supervisorName },
  { key: "supervisorPhone", header: "Supervisor Phone", width: 16, value: (d) => d.form.supervisorPhone },
  { key: "preferredDepartment", header: "Preferred Department", width: 30, value: (d) => departmentLabel(d.form.preferredDepartment) || String(d.form.preferredDepartment ?? "") },
  { key: "secondDepartment", header: "Second Department", width: 30, value: (d) => departmentLabel(d.form.secondDepartment) || String(d.form.secondDepartment ?? "") },
  { key: "departmentAssigned", header: "Department Assigned", width: 30, value: (d) => departmentLabel(d.departmentAssigned) || "" },
  { key: "paymentChoice", header: "Payment Choice", width: 12, value: (d) => paymentChoiceLabel(d.form.paymentChoice) },
  { key: "feeRwf", header: "Fee (RWF)", width: 12, value: (d) => d.feeRwf },
  { key: "paymentMethod", header: "Payment Method", width: 12, value: (d) => d.payment?.method ?? "MOMO" },
  { key: "paymentVerified", header: "Payment Verified", width: 12, value: (d) => (d.paymentVerified ? "Yes" : "No") },
  { key: "transactionId", header: "Transaction ID", width: 22, value: (d) => d.payment?.transactionId ?? "" },
  { key: "proofFilename", header: "Proof Filename", width: 26, value: (d) => d.payment?.proof?.filename ?? "" },
  { key: "proofSubmittedAt", header: "Proof Submitted At", width: 22, value: (d) => iso(d.payment?.proof?.uploadedAt) ?? "" },
  { key: "paymentSubmissions", header: "Payment Submissions", width: 12, value: (d) => d.payment?.submissions ?? 0 },
  { key: "proofRejectionReason", header: "Proof Rejection Reason", width: 28, value: (d) => d.payment?.rejectionReason ?? "" },
  { key: "representative", header: "RTGroup Representative", width: 22, value: (d) => d.representative ?? "" },
  { key: "adminSignature", header: "Admin Signature", width: 22, value: (d) => d.adminSignature ?? "" },
  { key: "studentSignature", header: "Student Signature", width: 22, value: (d) => d.form.signature },
  { key: "submittedAt", header: "Submitted At", width: 22, value: (d) => iso(d.submittedAt) ?? "" },
  { key: "approvedAt", header: "Approved At", width: 22, value: (d) => iso(d.approvedAt) ?? "" },
  { key: "rejectedAt", header: "Rejected At", width: 22, value: (d) => iso(d.rejectedAt) ?? "" },
  { key: "rejectionReason", header: "Registration Rejection Reason", width: 28, value: (d) => d.rejectionReason ?? "" },
  { key: "declarationAccepted", header: "Declaration Accepted", width: 12, value: (d) => (d.form.declarationAccepted ? "Yes" : "No") },
  { key: "smsConsent", header: "SMS Consent", width: 10, value: (d) => (d.form.smsConsent ? "Yes" : "No") },
  { key: "hasProjects", header: "Has Projects", width: 10, value: (d) => yesNoLabel(d.form.hasProjects) },
  { key: "projectsDescription", header: "Projects Description", width: 36, value: (d) => d.form.projectsDescription ?? "" },
  { key: "currentSkills", header: "Current Skills", width: 36, value: (d) => d.form.currentSkills },
  { key: "hasInternship", header: "Has Internship", width: 10, value: (d) => yesNoLabel(d.form.hasInternship) },
  { key: "desiredSkills", header: "Desired Skills", width: 36, value: (d) => d.form.desiredSkills },
  { key: "motivation", header: "Motivation", width: 36, value: (d) => d.form.motivation },
  { key: "readyForPractical", header: "Ready for Practical", width: 10, value: (d) => yesNoLabel(d.form.readyForPractical) },
  { key: "whatsappSameAsPhone", header: "WhatsApp Same as Phone", width: 12, value: (d) => (d.form.whatsappSameAsPhone ? "Yes" : "No") },
];

function exportCellValue(column: ExportColumn, doc: RegistrationLean): ExportCell {
  const raw = column.value(doc);
  return typeof raw === "number" ? raw : escapeSpreadsheetText(String(raw ?? ""));
}

function csvCell(value: ExportCell): string {
  const text = typeof value === "number" ? String(value) : escapeSpreadsheetText(String(value ?? ""));
  if (/[",\r\n]/.test(text) || /^\s|\s$/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** UTF-8 CSV with BOM (Excel-friendly) and formula-injection escaping. */
export function buildRegistrationsCsv(docs: RegistrationLean[]): string {
  const lines: string[] = [];
  lines.push(EXPORT_COLUMNS.map((column) => csvCell(column.header)).join(","));
  for (const doc of docs) {
    lines.push(
      EXPORT_COLUMNS.map((column) => csvCell(exportCellValue(column, doc))).join(","),
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

/** Excel workbook (.xlsx) with formatted header and formula-injection escaping. */
export async function buildRegistrationsXlsx(docs: RegistrationLean[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "RTGroup HSW-2027";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Registrations", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = EXPORT_COLUMNS.map((column) => ({
    header: column.header,
    key: column.key,
    width: column.width,
  }));

  for (const doc of docs) {
    const row: Record<string, ExportCell> = {};
    for (const column of EXPORT_COLUMNS) {
      row[column.key] = exportCellValue(column, doc);
    }
    sheet.addRow(row);
  }

  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0A4F80" },
  };
  header.alignment = { vertical: "middle", wrapText: true };
  header.height = 28;
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: EXPORT_COLUMNS.length },
  };
  for (const column of EXPORT_COLUMNS) {
    sheet.getColumn(column.key).alignment = { vertical: "top", wrapText: true };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer as ArrayBuffer);
}

function exportStamp(now: Date = new Date()): string {
  return now.toISOString().replace(/[-:]/g, "").slice(0, 13);
}

export function exportFilename(format: "csv" | "xlsx", now: Date = new Date()): string {
  return `hsw-2027-registrations-${exportStamp(now)}.${format}`;
}

export function departmentLabel(id: string | undefined | null): string {
  const department = getDepartment(id);
  return department ? department.name : "";
}
