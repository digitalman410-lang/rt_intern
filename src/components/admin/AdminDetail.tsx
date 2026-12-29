"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { formatBytes, formatDateTime } from "@/components/registration/ui";
import {
  AdminSection,
  AdminStatusBadge,
  FieldError,
  InfoRow,
  adminButtonDanger,
  adminButtonGhost,
  adminButtonPrimary,
  adminButtonSecondary,
  adminHintClass,
  adminInputClass,
  adminLabelClass,
  adminTextareaClass,
  genderLabel,
  paymentChoiceLabel,
  yesNoLabel,
} from "@/components/admin/ui";
import type {
  AdminRegistrationDetail,
  AdminRegistrationDetailResponse,
  AdminSmsResult,
  ApiErrorBody,
} from "@/lib/api-types";
import {
  ADMIN_REASON_MAX_LENGTH,
  DEPARTMENTS,
  STATUS_LABELS,
  formatRwf,
  getDepartment,
  type SubmittedStatus,
} from "@/lib/constants";
import { formatPhoneForDisplay } from "@/lib/phone";
import {
  ADMIN_DATA_CHANGED_EVENT,
  type AdminDataChangedDetail,
} from "@/lib/site-notifications";
import { cn } from "@/lib/utils";

interface AdminDetailProps {
  regNumber: string;
  adminName: string;
  onBack: () => void;
  onUnauthorized: () => void;
}

interface Feedback {
  tone: "success" | "error" | "info";
  text: string;
}

type ActionErrorBody = ApiErrorBody & {
  fieldErrors?: Record<string, string>;
  status?: SubmittedStatus;
};

type ActionJson =
  | {
      ok: true;
      registration?: AdminRegistrationDetail;
      sms?: AdminSmsResult;
    }
  | ActionErrorBody
  | null;

function deptLabel(id: string | undefined | null): string {
  if (!id) return "";
  return getDepartment(id)?.name ?? id;
}

function actionErrorMessage(error: ActionErrorBody | null): string {
  if (!error) return "The action failed. Please try again.";
  switch (error.error) {
    case "UNAUTHORIZED":
      return "Your session has expired. Sign in again.";
    case "INVALID_STATUS":
      return "This action is not allowed for the registration's current status.";
    case "ALREADY_VERIFIED":
      return "This payment is already verified.";
    case "PAYMENT_NOT_VERIFIED":
      return "Verify the payment before approving the registration.";
    case "NOT_FOUND":
      return "Registration not found.";
    case "SETUP_REQUIRED":
      return error.message ?? "System setup required.";
    case "INVALID_BODY":
      return error.fieldErrors && Object.keys(error.fieldErrors).length > 0
        ? "Check the highlighted fields."
        : "Check the form and try again.";
    default:
      return error.message ?? "The action failed. Please try again.";
  }
}

function feedbackClass(tone: Feedback["tone"]): string {
  if (tone === "success") return "border-success/30 bg-success-soft text-success";
  if (tone === "error") return "border-danger/30 bg-danger-soft text-danger";
  return "border-primary/25 bg-primary-soft text-primary";
}

/**
 * Admin registration detail: full submitted form, payment proof viewer,
 * payment verification / rejection, department assignment, approval or
 * rejection with typed signature, SMS resend, status history and audit trail.
 */
export function AdminDetail({
  regNumber,
  adminName,
  onBack,
  onUnauthorized,
}: AdminDetailProps) {
  const [detail, setDetail] = useState<AdminRegistrationDetail | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [problem, setProblem] = useState<"not_found" | "server" | "network" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [deptValue, setDeptValue] = useState("");
  const [proofReason, setProofReason] = useState("");
  const [approveDept, setApproveDept] = useState("");
  const [approveRepresentative, setApproveRepresentative] = useState(adminName);
  const [approveSignature, setApproveSignature] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [rejectRepresentative, setRejectRepresentative] = useState(adminName);
  const [rejectSignature, setRejectSignature] = useState("");

  const seqRef = useRef(0);

  const loadDetail = useCallback(
    async (options?: { silent?: boolean }): Promise<void> => {
      const seq = ++seqRef.current;
      if (options?.silent) {
        setRefreshing(true);
      } else {
        setState("loading");
        setProblem(null);
      }
      try {
        const response = await fetch(
          `/api/admin/registrations/${encodeURIComponent(regNumber)}`,
          { credentials: "same-origin", cache: "no-store" },
        );
        if (response.status === 401) {
          onUnauthorized();
          return;
        }
        const json = (await response.json().catch(() => null)) as
          | AdminRegistrationDetailResponse
          | ApiErrorBody
          | null;
        if (seq !== seqRef.current) return;

        if (response.ok && json && json.ok) {
          const next = json.registration;
          setDetail(next);
          const preferred = next.departmentAssigned ?? next.form.preferredDepartment;
          setDeptValue(preferred);
          setApproveDept(preferred);
          setApproveRepresentative(next.representative ?? adminName);
          setRejectRepresentative(next.representative ?? adminName);
          setState("ready");
          return;
        }

        if (!options?.silent) {
          setProblem(response.status === 404 ? "not_found" : "server");
          setState("error");
        }
      } catch {
        if (seq === seqRef.current && !options?.silent) {
          setProblem("network");
          setState("error");
        }
      } finally {
        if (seq === seqRef.current) setRefreshing(false);
      }
    },
    [regNumber, adminName, onUnauthorized],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (!cancelled) await loadDetail();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadDetail]);

  useEffect(() => {
    const handleDataChanged = (event: Event) => {
      const detail = (event as CustomEvent<AdminDataChangedDetail>).detail;
      if (!detail?.regNumber || detail.regNumber === regNumber) {
        void loadDetail({ silent: true });
      }
    };
    window.addEventListener(ADMIN_DATA_CHANGED_EVENT, handleDataChanged);
    return () => window.removeEventListener(ADMIN_DATA_CHANGED_EVENT, handleDataChanged);
  }, [loadDetail, regNumber]);

  function clearFieldError(key: string): void {
    setFieldErrors((previous) => {
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  }

  async function runAction(
    path: string,
    body: Record<string, unknown> | undefined,
    actionName: string,
    successFeedback: (result: {
      registration?: AdminRegistrationDetail;
      sms?: AdminSmsResult;
    }) => Feedback,
    afterSuccess?: (registration: AdminRegistrationDetail) => void,
  ): Promise<void> {
    if (action) return;
    setAction(actionName);
    setFeedback(null);
    setFieldErrors({});
    try {
      const response = await fetch(
        `/api/admin/registrations/${encodeURIComponent(regNumber)}/${path}`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        },
      );
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const json = (await response.json().catch(() => null)) as ActionJson;

      if (response.ok && json && json.ok) {
        if (json.registration) {
          setDetail(json.registration);
          afterSuccess?.(json.registration);
        }
        setFeedback(successFeedback({ registration: json.registration, sms: json.sms }));
        return;
      }

      const errorBody = json && json.ok === false ? json : null;
      if (errorBody?.fieldErrors && Object.keys(errorBody.fieldErrors).length > 0) {
        setFieldErrors(errorBody.fieldErrors);
      }
      setFeedback({ tone: "error", text: actionErrorMessage(errorBody) });
    } catch {
      setFeedback({
        tone: "error",
        text: "Network error. Check your connection and try again.",
      });
    } finally {
      setAction(null);
    }
  }

  function handleRejectProofSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const reason = proofReason.trim();
    if (reason.length < 3) {
      setFieldErrors({ reason: "Enter a reason (at least 3 characters)." });
      return;
    }
    void runAction(
      "reject-payment",
      { reason },
      "reject-payment",
      () => ({
        tone: "success",
        text: "Payment proof rejected. The applicant can submit a new proof.",
      }),
      () => setProofReason(""),
    );
  }

  function handleAssignDepartmentSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!deptValue) {
      setFieldErrors({ departmentAssigned: "Choose a department." });
      return;
    }
    void runAction(
      "assign-department",
      { departmentAssigned: deptValue },
      "assign-department",
      () => ({ tone: "success", text: "Department saved." }),
      (next) => {
        setDeptValue(next.departmentAssigned ?? deptValue);
        setApproveDept(next.departmentAssigned ?? next.form.preferredDepartment);
      },
    );
  }

  function handleApproveSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void runAction(
      "approve",
      {
        departmentAssigned: approveDept,
        representative: approveRepresentative.trim(),
        signature: approveSignature.trim(),
      },
      "approve",
      () => ({
        tone: "success",
        text: "Registration approved. The applicant will be notified by SMS.",
      }),
      (next) => {
        setDeptValue(next.departmentAssigned ?? approveDept);
      },
    );
  }

  function handleRejectSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void runAction(
      "reject",
      {
        reason: rejectReason.trim(),
        representative: rejectRepresentative.trim(),
        signature: rejectSignature.trim(),
      },
      "reject",
      () => ({
        tone: "success",
        text: "Registration rejected. The applicant will be notified by SMS.",
      }),
    );
  }

  function handleResendSms(): void {
    void runAction("resend-sms", undefined, "resend-sms", ({ sms }) => {
      if (!sms) return { tone: "success", text: "SMS request completed." };
      if (sms.status === "MOCK") {
        return {
          tone: "success",
          text: `SMS logged (mock provider) using template "${sms.template}".`,
        };
      }
      if (sms.status === "SENT") {
        return {
          tone: "success",
          text: `SMS sent via Pindo using template "${sms.template}".`,
        };
      }
      if (sms.status === "SKIPPED") {
        return {
          tone: "info",
          text: `SMS skipped (duplicate) using template "${sms.template}".`,
        };
      }
      return {
        tone: "error",
        text: `SMS could not be sent: ${sms.error ?? "provider error"}. Check the server logs; the registration was not changed.`,
      };
    });
  }

  if (state === "loading" && !detail) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onBack} className={adminButtonGhost}>
          ← All registrations
        </button>
        <p role="status" className="text-sm text-muted">
          Loading registration {regNumber}…
        </p>
      </div>
    );
  }

  if (state === "error" || !detail) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onBack} className={adminButtonGhost}>
          ← All registrations
        </button>
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm leading-relaxed text-danger"
        >
          <span className="font-medium">
            {problem === "not_found"
              ? "Registration not found."
              : problem === "network"
                ? "Network error. Check your connection and try again."
                : "Could not load this registration. Check the server connection and try again."}
          </span>
          <button
            type="button"
            onClick={() => {
              void loadDetail();
            }}
            className={adminButtonSecondary}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const form = detail.form;
  const proof = detail.payment.proof;
  const isFinal = detail.status === "APPROVED" || detail.status === "REJECTED";
  const canApprove = detail.status === "PAYMENT_SUBMITTED" && detail.paymentVerified;
  const showPaymentActions = detail.status === "PAYMENT_SUBMITTED";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className={adminButtonGhost}>
          ← All registrations
        </button>
        <button
          type="button"
          onClick={() => {
            void loadDetail({ silent: true });
          }}
          disabled={refreshing}
          className={adminButtonSecondary}
        >
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-primary">
            Registration
          </p>
          <h1 className="mt-1 break-all text-2xl font-bold leading-tight tracking-tight text-ink sm:text-3xl">
            {detail.regNumber}
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Submitted {formatDateTime(detail.submittedAt)} · {formatRwf(detail.feeRwf)}
          </p>
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <AdminStatusBadge status={detail.status} className="px-3 py-1.5 text-sm" />
          <span className="text-xs text-muted">
            {detail.paymentVerified ? "Payment verified" : "Payment not verified"}
          </span>
        </div>
      </div>

      {feedback ? (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          className={cn(
            "rounded-xl border p-3 text-sm font-medium leading-relaxed",
            feedbackClass(feedback.tone),
          )}
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
        <div className="space-y-4 lg:col-span-2">
          <AdminSection
            title="Payment & proof"
            description="Manual Mobile Money payment and uploaded proof."
          >
            <dl>
              <InfoRow label="Fee" value={formatRwf(detail.feeRwf)} />
              <InfoRow label="Payment choice" value={paymentChoiceLabel(form.paymentChoice)} />
              <InfoRow
                label="Method"
                value={detail.payment.method === "MOMO" ? "Mobile Money (MoMo)" : detail.payment.method}
              />
              <InfoRow
                label="Transaction ID"
                value={detail.payment.transactionId ?? "Not submitted"}
              />
              <InfoRow label="Submissions" value={String(detail.payment.submissions)} />
              <InfoRow
                label="Payment verified"
                value={
                  detail.paymentVerified
                    ? `Yes${detail.payment.verifiedByName ? ` — ${detail.payment.verifiedByName}` : ""}${detail.payment.verifiedAt ? ` · ${formatDateTime(detail.payment.verifiedAt)}` : ""}`
                    : "No"
                }
              />
              {detail.payment.rejectionReason ? (
                <InfoRow
                  label="Proof rejection reason"
                  value={`${detail.payment.rejectionReason}${detail.payment.rejectedAt ? ` (${formatDateTime(detail.payment.rejectedAt)})` : ""}`}
                  stacked
                />
              ) : null}
              {proof ? (
                <>
                  <InfoRow
                    label="Proof file"
                    value={`${proof.filename} (${formatBytes(proof.size)})`}
                  />
                  <InfoRow label="Proof uploaded" value={formatDateTime(proof.uploadedAt)} />
                </>
              ) : (
                <InfoRow label="Proof file" value="No proof uploaded yet" />
              )}
            </dl>

            {proof ? (
              <div className="mt-4 rounded-xl border border-line bg-canvas p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ink">Proof preview</p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/api/proofs/${proof.fileId}`}
                      target="_blank"
                      rel="noreferrer"
                      className={cn(adminButtonSecondary, "min-h-11 px-3 py-1.5")}
                    >
                      Open proof
                    </a>
                    <a
                      href={`/api/proofs/${proof.fileId}?download=1`}
                      className={cn(adminButtonSecondary, "min-h-11 px-3 py-1.5")}
                    >
                      Download
                    </a>
                  </div>
                </div>
                {proof.contentType === "application/pdf" ? (
                  <iframe
                    title={`Payment proof PDF for ${detail.regNumber}`}
                    src={`/api/proofs/${proof.fileId}`}
                    className="mt-3 h-80 w-full rounded-lg border border-line bg-surface"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/proofs/${proof.fileId}`}
                    alt={`Payment proof for ${detail.regNumber}`}
                    className="mt-3 max-h-96 w-full rounded-lg border border-line bg-surface object-contain"
                    loading="lazy"
                  />
                )}
                <p className="mt-2 break-all text-xs leading-relaxed text-subtle">
                  {proof.contentType} · {formatBytes(proof.size)} · SHA-256 {proof.sha256.slice(0, 16)}…
                </p>
              </div>
            ) : null}
          </AdminSection>

          <AdminSection title="Student details">
            <dl>
              <InfoRow label="Full name" value={form.fullName} />
              <InfoRow label="Date of birth" value={form.dateOfBirth} />
              <InfoRow label="Gender" value={genderLabel(form.gender)} />
              <InfoRow label="Phone" value={formatPhoneForDisplay(form.phone)} />
              <InfoRow
                label="Parent/guardian name"
                value={form.parentGuardianName}
              />
              <InfoRow
                label="Parent/guardian phone"
                value={formatPhoneForDisplay(form.parentGuardianPhone)}
              />
              <InfoRow label="WhatsApp" value={formatPhoneForDisplay(form.whatsapp)} />
              <InfoRow label="Email" value={form.email} />
              <InfoRow label="Residence" value={form.residence} />
            </dl>
          </AdminSection>

          <AdminSection title="Academic details">
            <dl>
              <InfoRow label="School / Institution" value={form.schoolName} />
              <InfoRow label="Level" value={form.level} />
              <InfoRow label="Option / Trade" value={form.option} />
              <InfoRow label="Academic year" value={form.academicYear} />
              <InfoRow label="Supervisor" value={form.supervisorName} />
              <InfoRow
                label="Supervisor phone"
                value={formatPhoneForDisplay(form.supervisorPhone)}
              />
            </dl>
            <div className="mt-4 border-t border-line pt-3">
              <dl>
                <InfoRow label="Preferred department" value={deptLabel(form.preferredDepartment)} />
                <InfoRow
                  label="Second department"
                  value={form.secondDepartment ? deptLabel(form.secondDepartment) : "None"}
                />
                <InfoRow
                  label="Department assigned"
                  value={
                    detail.departmentAssigned
                      ? deptLabel(detail.departmentAssigned)
                      : "Not assigned yet"
                  }
                />
              </dl>
            </div>
          </AdminSection>

          <AdminSection title="Practical skills & motivation">
            <dl>
              <InfoRow label="Has done projects" value={yesNoLabel(form.hasProjects)} />
              {form.hasProjects === "YEGO" ? (
                <InfoRow label="Projects" value={form.projectsDescription} stacked />
              ) : null}
              <InfoRow label="Current skills" value={form.currentSkills} stacked />
              <InfoRow label="Has internship" value={yesNoLabel(form.hasInternship)} />
              <InfoRow label="Desired skills" value={form.desiredSkills} stacked />
              <InfoRow label="Motivation" value={form.motivation} stacked />
              <InfoRow
                label="Ready for practical training"
                value={yesNoLabel(form.readyForPractical)}
              />
            </dl>
          </AdminSection>

          <AdminSection title="Declaration">
            <dl>
              <InfoRow label="Student signature" value={form.signature} />
              <InfoRow
                label="Declaration accepted"
                value={form.declarationAccepted ? "Yes" : "No"}
              />
              <InfoRow label="SMS consent" value={form.smsConsent ? "Yes" : "No"} />
            </dl>
          </AdminSection>
        </div>

        <div className="space-y-4 lg:col-span-1">
          <AdminSection title="Admin actions">
            {isFinal ? (
              <div className="space-y-3">
                <div
                  className={cn(
                    "rounded-xl border p-3",
                    detail.status === "APPROVED"
                      ? "border-success/30 bg-success-soft"
                      : "border-danger/25 bg-danger-soft",
                  )}
                >
                  <p
                    className={cn(
                      "text-sm font-bold",
                      detail.status === "APPROVED" ? "text-success" : "text-danger",
                    )}
                  >
                    {STATUS_LABELS[detail.status].en}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-ink">
                    {detail.status === "APPROVED"
                      ? "This registration has been approved. Final status, representative and signature are locked."
                      : "This registration has been rejected. Final status, representative and signature are locked."}
                  </p>
                </div>
                <dl>
                  {detail.departmentAssigned ? (
                    <InfoRow
                      label="Department assigned"
                      value={deptLabel(detail.departmentAssigned)}
                    />
                  ) : null}
                  {detail.representative ? (
                    <InfoRow label="RTGroup representative" value={detail.representative} />
                  ) : null}
                  {detail.adminSignature ? (
                    <InfoRow label="Typed signature" value={detail.adminSignature} />
                  ) : null}
                  {detail.approvedAt ? (
                    <InfoRow label="Approved at" value={formatDateTime(detail.approvedAt)} />
                  ) : null}
                  {detail.rejectedAt ? (
                    <InfoRow label="Rejected at" value={formatDateTime(detail.rejectedAt)} />
                  ) : null}
                  {detail.rejectionReason ? (
                    <InfoRow label="Rejection reason" value={detail.rejectionReason} stacked />
                  ) : null}
                </dl>
              </div>
            ) : (
              <div className="space-y-5">
                {showPaymentActions ? (
                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-ink">Payment verification</h3>
                    {detail.paymentVerified ? (
                      <p className="rounded-xl border border-success/30 bg-success-soft p-3 text-sm leading-relaxed text-success">
                        Payment verified
                        {detail.payment.verifiedByName
                          ? ` by ${detail.payment.verifiedByName}`
                          : ""}
                        {detail.payment.verifiedAt
                          ? ` on ${formatDateTime(detail.payment.verifiedAt)}`
                          : ""}
                        . You can approve the registration below.
                      </p>
                    ) : (
                      <>
                        <p className={adminHintClass}>
                          Check the transaction ID and proof preview, then verify the payment.
                          Payment must be verified before approval.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            void runAction(
                              "verify-payment",
                              undefined,
                              "verify-payment",
                              () => ({ tone: "success", text: "Payment verified." }),
                            );
                          }}
                          disabled={action !== null}
                          className={cn(adminButtonPrimary, "w-full")}
                        >
                          {action === "verify-payment" ? "Verifying…" : "Verify payment"}
                        </button>
                      </>
                    )}

                    <form
                      onSubmit={handleRejectProofSubmit}
                      className="space-y-2 border-t border-line pt-3"
                    >
                      <label htmlFor="admin-proof-reason" className={adminLabelClass}>
                        Reject payment proof
                      </label>
                      <p className={adminHintClass}>
                        Returns the registration to “Awaiting payment” so the applicant can
                        upload a new proof. The reason is shown to them and sent by SMS.
                      </p>
                      <textarea
                        id="admin-proof-reason"
                        value={proofReason}
                        onChange={(event) => {
                          setProofReason(event.target.value);
                          clearFieldError("reason");
                        }}
                        rows={2}
                        maxLength={ADMIN_REASON_MAX_LENGTH}
                        className={adminTextareaClass}
                        placeholder="e.g. Transaction ID not found on the MoMo statement"
                        aria-invalid={Boolean(fieldErrors.reason)}
                        aria-describedby={fieldErrors.reason ? "admin-proof-reason-error" : undefined}
                      />
                      <FieldError id="admin-proof-reason-error" message={fieldErrors.reason} />
                      <button
                        type="submit"
                        disabled={action !== null}
                        className={cn(adminButtonDanger, "w-full")}
                      >
                        {action === "reject-payment" ? "Rejecting proof…" : "Reject payment proof"}
                      </button>
                    </form>
                  </div>
                ) : null}

                <form
                  onSubmit={handleAssignDepartmentSubmit}
                  className={cn(
                    "space-y-2",
                    showPaymentActions && "border-t border-line pt-4",
                  )}
                >
                  <h3 className="text-sm font-bold text-ink">Department assigned</h3>
                  <label htmlFor="admin-department" className={adminLabelClass}>
                    Department
                  </label>
                  <select
                    id="admin-department"
                    value={deptValue}
                    onChange={(event) => {
                      setDeptValue(event.target.value);
                      clearFieldError("departmentAssigned");
                    }}
                    className={adminInputClass}
                    aria-invalid={Boolean(fieldErrors.departmentAssigned)}
                  >
                    {DEPARTMENTS.map((department) => (
                      <option key={department.id} value={department.id}>
                        {department.name}
                      </option>
                    ))}
                  </select>
                  <FieldError
                    id="admin-department-error"
                    message={fieldErrors.departmentAssigned}
                  />
                  <p className={adminHintClass}>
                    Preferred: {deptLabel(form.preferredDepartment)}
                    {form.secondDepartment
                      ? ` · Second: ${deptLabel(form.secondDepartment)}`
                      : ""}
                  </p>
                  <button
                    type="submit"
                    disabled={action !== null}
                    className={cn(adminButtonSecondary, "w-full")}
                  >
                    {action === "assign-department" ? "Saving…" : "Save department"}
                  </button>
                </form>

                {canApprove ? (
                  <form
                    onSubmit={handleApproveSubmit}
                    className="space-y-3 border-t border-line pt-4"
                  >
                    <h3 className="text-sm font-bold text-ink">Approve registration</h3>
                    <p className={adminHintClass}>
                      Confirm the department and sign as the RTGroup representative.
                    </p>
                    <div>
                      <label htmlFor="admin-approve-department" className={adminLabelClass}>
                        Department assigned
                      </label>
                      <select
                        id="admin-approve-department"
                        value={approveDept}
                        onChange={(event) => {
                          setApproveDept(event.target.value);
                          clearFieldError("departmentAssigned");
                        }}
                        className={cn(adminInputClass, "mt-1")}
                        aria-invalid={Boolean(fieldErrors.departmentAssigned)}
                      >
                        {DEPARTMENTS.map((department) => (
                          <option key={department.id} value={department.id}>
                            {department.name}
                          </option>
                        ))}
                      </select>
                      <FieldError
                        id="admin-approve-department-error"
                        message={fieldErrors.departmentAssigned}
                      />
                    </div>
                    <div>
                      <label htmlFor="admin-approve-representative" className={adminLabelClass}>
                        RTGroup representative
                      </label>
                      <input
                        id="admin-approve-representative"
                        value={approveRepresentative}
                        onChange={(event) => {
                          setApproveRepresentative(event.target.value);
                          clearFieldError("representative");
                        }}
                        maxLength={120}
                        autoComplete="name"
                        className={cn(adminInputClass, "mt-1")}
                        aria-invalid={Boolean(fieldErrors.representative)}
                        aria-describedby={
                          fieldErrors.representative ? "admin-approve-representative-error" : undefined
                        }
                      />
                      <FieldError
                        id="admin-approve-representative-error"
                        message={fieldErrors.representative}
                      />
                    </div>
                    <div>
                      <label htmlFor="admin-approve-signature" className={adminLabelClass}>
                        Typed signature
                      </label>
                      <input
                        id="admin-approve-signature"
                        value={approveSignature}
                        onChange={(event) => {
                          setApproveSignature(event.target.value);
                          clearFieldError("signature");
                        }}
                        maxLength={120}
                        autoComplete="off"
                        placeholder="Type the representative's name"
                        className={cn(adminInputClass, "mt-1")}
                        aria-invalid={Boolean(fieldErrors.signature)}
                        aria-describedby={
                          fieldErrors.signature
                            ? "admin-approve-signature-error"
                            : "admin-approve-signature-hint"
                        }
                      />
                      <p id="admin-approve-signature-hint" className={adminHintClass}>
                        Must match the representative name exactly.
                      </p>
                      <FieldError
                        id="admin-approve-signature-error"
                        message={fieldErrors.signature}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={action !== null}
                      className={cn(adminButtonPrimary, "w-full")}
                    >
                      {action === "approve" ? "Approving…" : "Approve registration"}
                    </button>
                  </form>
                ) : null}

                {detail.status === "PAYMENT_SUBMITTED" && !detail.paymentVerified ? (
                  <p
                    className={cn(
                      "border-t border-line pt-4 text-xs leading-relaxed text-muted",
                      !showPaymentActions && "border-t-0 pt-0",
                    )}
                  >
                    Approval is enabled after the payment is verified.
                  </p>
                ) : null}

                <details className="border-t border-line pt-4">
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-danger">
                    Reject application…
                  </summary>
                  <form onSubmit={handleRejectSubmit} className="mt-3 space-y-3">
                    <p className={adminHintClass}>
                      Rejecting ends the registration. The reason is shown on the status page
                      and sent by SMS.
                    </p>
                    <div>
                      <label htmlFor="admin-reject-reason" className={adminLabelClass}>
                        Reason
                      </label>
                      <textarea
                        id="admin-reject-reason"
                        value={rejectReason}
                        onChange={(event) => {
                          setRejectReason(event.target.value);
                          clearFieldError("reason");
                        }}
                        rows={2}
                        maxLength={ADMIN_REASON_MAX_LENGTH}
                        className={cn(adminTextareaClass, "mt-1")}
                        aria-invalid={Boolean(fieldErrors.reason)}
                        aria-describedby={
                          fieldErrors.reason ? "admin-reject-reason-error" : undefined
                        }
                      />
                      <FieldError id="admin-reject-reason-error" message={fieldErrors.reason} />
                    </div>
                    <div>
                      <label htmlFor="admin-reject-representative" className={adminLabelClass}>
                        RTGroup representative
                      </label>
                      <input
                        id="admin-reject-representative"
                        value={rejectRepresentative}
                        onChange={(event) => {
                          setRejectRepresentative(event.target.value);
                          clearFieldError("representative");
                        }}
                        maxLength={120}
                        autoComplete="name"
                        className={cn(adminInputClass, "mt-1")}
                        aria-invalid={Boolean(fieldErrors.representative)}
                      />
                      <FieldError
                        id="admin-reject-representative-error"
                        message={fieldErrors.representative}
                      />
                    </div>
                    <div>
                      <label htmlFor="admin-reject-signature" className={adminLabelClass}>
                        Typed signature
                      </label>
                      <input
                        id="admin-reject-signature"
                        value={rejectSignature}
                        onChange={(event) => {
                          setRejectSignature(event.target.value);
                          clearFieldError("signature");
                        }}
                        maxLength={120}
                        autoComplete="off"
                        placeholder="Type the representative's name"
                        className={cn(adminInputClass, "mt-1")}
                        aria-invalid={Boolean(fieldErrors.signature)}
                      />
                      <FieldError
                        id="admin-reject-signature-error"
                        message={fieldErrors.signature}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={action !== null}
                      className={cn(adminButtonDanger, "w-full")}
                    >
                      {action === "reject" ? "Rejecting…" : "Reject application"}
                    </button>
                  </form>
                </details>
              </div>
            )}

            <div className="mt-5 border-t border-line pt-4">
              <h3 className="text-sm font-bold text-ink">SMS notification</h3>
              <p className={adminHintClass}>
                Resend the current status message to {formatPhoneForDisplay(form.phone)}.
              </p>
              <button
                type="button"
                onClick={handleResendSms}
                disabled={action !== null}
                className={cn(adminButtonSecondary, "mt-2 w-full")}
              >
                {action === "resend-sms" ? "Sending…" : "Resend SMS"}
              </button>
            </div>
          </AdminSection>

          <AdminSection title="Status history">
            <ol className="space-y-3">
              {detail.statusHistory.map((entry, index) => (
                <li
                  key={`${entry.status}-${entry.at}-${index}`}
                  className="border-b border-line pb-3 last:border-b-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <AdminStatusBadge status={entry.status} />
                    <span className="text-xs text-muted">{formatDateTime(entry.at)}</span>
                  </div>
                  {entry.byName ? (
                    <p className="mt-1 text-xs text-muted">By {entry.byName}</p>
                  ) : null}
                  {entry.reason ? (
                    <p className="mt-1 break-words text-sm leading-relaxed text-ink">
                      {entry.reason}
                    </p>
                  ) : null}
                </li>
              ))}
              {detail.statusHistory.length === 0 ? (
                <li className="text-sm text-muted">No status changes recorded.</li>
              ) : null}
            </ol>
          </AdminSection>

          <AdminSection title="Audit trail">
            {detail.auditTrail.length === 0 ? (
              <p className="text-sm text-muted">No admin actions yet.</p>
            ) : (
              <ul className="space-y-3">
                {detail.auditTrail.map((entry) => (
                  <li
                    key={entry.id}
                    className="border-b border-line pb-3 last:border-b-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <p className="text-xs font-bold uppercase tracking-wide text-primary">
                        {entry.action.replace(/_/g, " ")}
                      </p>
                      <span className="text-xs text-muted">
                        {formatDateTime(entry.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 break-words text-sm leading-relaxed text-ink">
                      {entry.summary}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">By {entry.actorName}</p>
                  </li>
                ))}
              </ul>
            )}
          </AdminSection>
        </div>
      </div>
    </div>
  );
}
