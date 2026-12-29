import { STATUS_LABELS, type SubmittedStatus } from "@/lib/constants";
import { inputClass } from "@/components/registration/ui";
import { cn } from "@/lib/utils";

/** Shared visual helpers for the private admin area. */

export const adminCardClass = "rounded-xl border border-line bg-surface p-4 shadow-card sm:p-5";

const buttonBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold leading-snug transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60";

export const adminButtonPrimary = cn(
  buttonBase,
  "bg-primary text-white shadow-card hover:bg-primary-hover active:bg-primary-active",
);

export const adminButtonSecondary = cn(
  buttonBase,
  "border border-line-strong bg-surface text-ink hover:bg-canvas active:bg-line/40",
);

export const adminButtonDanger = cn(
  buttonBase,
  "bg-danger text-white shadow-card hover:bg-danger-hover active:bg-danger-hover",
);

export const adminButtonGhost = cn(
  buttonBase,
  "text-primary hover:bg-primary-soft active:bg-primary-soft",
);

export const adminInputClass = inputClass;
export const adminTextareaClass = cn(inputClass, "min-h-24 py-2.5");
export const adminLabelClass = "block text-sm font-semibold leading-snug text-ink";
export const adminHintClass = "mt-1 text-xs leading-relaxed text-subtle";

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-xs font-medium leading-relaxed text-danger">
      {message}
    </p>
  );
}

const STATUS_STYLES: Record<SubmittedStatus, string> = {
  AWAITING_PAYMENT: "border-warning/30 bg-warning-soft text-warning",
  PAYMENT_SUBMITTED: "border-primary/25 bg-primary-soft text-primary",
  APPROVED: "border-success/30 bg-success-soft text-success",
  REJECTED: "border-danger/25 bg-danger-soft text-danger",
};

/** English status pill for the internal admin area (never color alone). */
export function AdminStatusBadge({
  status,
  className,
}: {
  status: SubmittedStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold leading-snug",
        STATUS_STYLES[status],
        className,
      )}
    >
      {STATUS_LABELS[status].en}
    </span>
  );
}

export function PaymentPill({
  tone,
  children,
  className,
}: {
  tone: "success" | "warning" | "danger" | "info" | "neutral";
  children: React.ReactNode;
  className?: string;
}) {
  const toneStyles: Record<typeof tone, string> = {
    success: "border-success/30 bg-success-soft text-success",
    warning: "border-warning/30 bg-warning-soft text-warning",
    danger: "border-danger/25 bg-danger-soft text-danger",
    info: "border-primary/25 bg-primary-soft text-primary",
    neutral: "border-line-strong/50 bg-canvas text-muted",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold leading-snug",
        toneStyles[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function InfoRow({
  label,
  value,
  stacked = false,
}: {
  label: string;
  value: React.ReactNode;
  stacked?: boolean;
}) {
  if (stacked) {
    return (
      <div className="border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
        <dt className="text-xs font-medium leading-relaxed text-subtle">{label}</dt>
        <dd className="mt-1 whitespace-pre-line break-words text-sm font-medium leading-relaxed text-ink">
          {value || "-"}
        </dd>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
      <dt className="text-xs font-medium leading-relaxed text-subtle">{label}</dt>
      <dd className="min-w-0 break-words text-right text-sm font-semibold leading-relaxed text-ink">
        {value || "-"}
      </dd>
    </div>
  );
}

export function AdminSection({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn(adminCardClass, className)}>
      <h2 className="text-base font-bold leading-snug text-ink">{title}</h2>
      {description ? (
        <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>
      ) : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Shared small display helpers for the admin area. */
export function genderLabel(value: string): string {
  if (value === "GABO") return "Male";
  if (value === "GORE") return "Female";
  return value;
}

export function yesNoLabel(value: string): string {
  if (value === "YEGO") return "Yes";
  if (value === "OYA") return "No";
  return value;
}

export function paymentChoiceLabel(value: string): string {
  if (value === "PAY_NOW") return "Pay now";
  if (value === "PAY_LATER") return "Pay later";
  return value;
}
