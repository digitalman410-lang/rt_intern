/** Shared visual classes for the payment / status / lookup surfaces. */

export const cardClass = "rounded-xl border border-line bg-surface p-4 shadow-card";

export const primaryButtonClass =
  "inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-white shadow-card transition-[background-color,transform,opacity] duration-150 ease-out hover:bg-primary-hover active:scale-[0.985] active:bg-primary-active disabled:cursor-wait disabled:opacity-70";

export const secondaryButtonClass =
  "inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-line-strong bg-surface px-4 py-2.5 text-ink transition-colors duration-150 hover:bg-canvas active:bg-line/40";

export const textLinkClass =
  "inline-flex min-h-11 items-center text-sm font-semibold text-primary underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:decoration-primary";

export const inputClass =
  "block w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3.5 text-base text-ink placeholder:text-subtle transition-colors duration-150 hover:border-subtle focus:border-primary aria-invalid:border-danger min-h-12 py-2.5";

export const labelClass = "text-sm font-semibold leading-snug text-ink";

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTime(iso: string | undefined | null): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}
