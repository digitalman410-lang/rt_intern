import { STATUS_LABELS, type SubmittedStatus } from "@/lib/constants";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<SubmittedStatus, string> = {
  AWAITING_PAYMENT: "border-warning/30 bg-warning-soft text-warning",
  PAYMENT_SUBMITTED: "border-primary/25 bg-primary-soft text-primary",
  APPROVED: "border-success/30 bg-success-soft text-success",
  REJECTED: "border-danger/25 bg-danger-soft text-danger",
};

/** Bilingual registration status pill (never depends on color alone). */
export function StatusBadge({
  status,
  className,
}: {
  status: SubmittedStatus;
  className?: string;
}) {
  const label = STATUS_LABELS[status];
  return (
    <span
      className={cn(
        "inline-flex max-w-full flex-wrap items-center gap-x-1 rounded-full border px-2.5 py-1 text-xs font-semibold leading-snug",
        STATUS_STYLES[status],
        className,
      )}
    >
      <span lang="rw">{label.rw}</span>
      <span aria-hidden="true" className="opacity-70">
        /
      </span>
      <span lang="en">{label.en}</span>
    </span>
  );
}
