import type { ReactNode } from "react";

import { Bi } from "@/components/i18n/Bi";
import { cn } from "@/lib/utils";

/** Shared visual primitives for the registration form fields. */

export const controlClass =
  "block w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3.5 text-base text-ink placeholder:text-subtle transition-colors duration-150 hover:border-subtle focus:border-primary aria-invalid:border-danger";

export const inputClass = cn(controlClass, "min-h-12 py-2.5");
export const textareaClass = cn(controlClass, "min-h-24 resize-y py-3 leading-relaxed");
export const selectClass = cn(controlClass, "min-h-12 appearance-none py-2.5 pr-10");

/** Join the ids referenced by `aria-describedby`, skipping empty entries. */
export function describedBy(...ids: Array<string | false | null | undefined>): string | undefined {
  const value = ids.filter(Boolean).join(" ");
  return value.length > 0 ? value : undefined;
}

export function FieldLabelText({
  rw,
  en,
  required = false,
  optional = false,
}: {
  rw: string;
  en: string;
  required?: boolean;
  optional?: boolean;
}) {
  return (
    <span className="text-sm font-semibold leading-snug text-ink">
      <Bi rw={rw} en={en} />
      {required ? (
        <span aria-hidden="true" className="ml-1 text-danger">
          *
        </span>
      ) : null}
      {optional ? (
        <span className="ml-1.5 text-xs font-medium normal-case text-subtle">
          <Bi rw="ntibisabwa" en="optional" />
        </span>
      ) : null}
    </span>
  );
}

export function FieldHint({
  id,
  children,
  className,
}: {
  id?: string;
  children?: ReactNode;
  className?: string;
}) {
  if (!children) return null;
  return (
    <p
      id={id}
      className={cn("text-[0.8125rem] leading-relaxed text-subtle", className ?? "mt-1.5")}
    >
      {children}
    </p>
  );
}

export function FieldError({
  id,
  message,
  className,
}: {
  id: string;
  message?: string;
  className?: string;
}) {
  if (!message) return null;
  return (
    <p
      id={id}
      role="alert"
      className={cn("mt-1.5 text-[0.8125rem] font-medium leading-snug text-danger", className)}
    >
      {message}
    </p>
  );
}

export function SelectionIndicator({
  checked,
  disabled = false,
}: {
  checked: boolean;
  disabled?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-150",
        checked
          ? "border-primary bg-primary"
          : disabled
            ? "border-line bg-surface"
            : "border-line-strong bg-surface",
      )}
    >
      {checked ? <span className="h-2 w-2 rounded-full bg-white" /> : null}
    </span>
  );
}
