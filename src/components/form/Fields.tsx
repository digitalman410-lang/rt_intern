"use client";

import type { ComponentProps } from "react";
import {
  useFormContext,
  useWatch,
  type FieldError as RhfFieldError,
  type FieldPath,
} from "react-hook-form";

import { Bi } from "@/components/i18n/Bi";
import type { FormValues } from "@/lib/form-defaults";
import { cn } from "@/lib/utils";

import {
  FieldError,
  FieldHint,
  FieldLabelText,
  describedBy,
  inputClass,
  textareaClass,
} from "./FormPrimitives";

/**
 * React Hook Form connected text inputs and textareas for the registration
 * form. Labels are bilingual, errors come from the shared Zod schema via
 * `zodResolver`, and every control is wired with `aria-invalid` /
 * `aria-describedby`.
 */

interface TextFieldOwnProps<N extends FieldPath<FormValues>> {
  name: N;
  labelRw: string;
  labelEn: string;
  hintRw?: string;
  hintEn?: string;
  maxLength?: number;
  placeholder?: string;
}

type TextFieldProps<N extends FieldPath<FormValues>> = TextFieldOwnProps<N> &
  Omit<
    ComponentProps<"input">,
    | "name"
    | "id"
    | "className"
    | "placeholder"
    | "maxLength"
    | "aria-invalid"
    | "aria-describedby"
    | "aria-required"
  >;

export function TextField<N extends FieldPath<FormValues>>({
  name,
  labelRw,
  labelEn,
  hintRw,
  hintEn,
  maxLength,
  placeholder,
  ...inputProps
}: TextFieldProps<N>) {
  const {
    register,
    formState: { errors },
  } = useFormContext<FormValues>();
  const error = errors[name] as RhfFieldError | undefined;
  const hintId = hintRw && hintEn ? `${name}-hint` : undefined;
  const errorId = `${name}-error`;

  return (
    <div>
      <label htmlFor={name} className="block">
        <FieldLabelText rw={labelRw} en={labelEn} required />
      </label>
      <input
        id={name}
        placeholder={placeholder}
        maxLength={maxLength}
        aria-required="true"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hintId, error ? errorId : undefined)}
        className={cn(inputClass, "mt-1.5")}
        {...inputProps}
        {...register(name)}
      />
      <FieldHint id={hintId}>
        {hintRw && hintEn ? <Bi rw={hintRw} en={hintEn} /> : null}
      </FieldHint>
      <FieldError id={errorId} message={error?.message} />
    </div>
  );
}

interface TextAreaFieldOwnProps<N extends FieldPath<FormValues>> {
  name: N;
  labelRw: string;
  labelEn: string;
  hintRw?: string;
  hintEn?: string;
  maxLength: number;
}

type TextAreaFieldProps<N extends FieldPath<FormValues>> = TextAreaFieldOwnProps<N> &
  Omit<
    ComponentProps<"textarea">,
    | "name"
    | "id"
    | "className"
    | "maxLength"
    | "aria-invalid"
    | "aria-describedby"
    | "aria-required"
  >;

export function TextAreaField<N extends FieldPath<FormValues>>({
  name,
  labelRw,
  labelEn,
  hintRw,
  hintEn,
  maxLength,
  rows = 3,
  ...textareaProps
}: TextAreaFieldProps<N>) {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<FormValues>();
  const error = errors[name] as RhfFieldError | undefined;
  const rawValue = useWatch({ control, name });
  const length = typeof rawValue === "string" ? rawValue.length : 0;
  const hintId = hintRw && hintEn ? `${name}-hint` : undefined;
  const errorId = `${name}-error`;

  return (
    <div>
      <label htmlFor={name} className="block">
        <FieldLabelText rw={labelRw} en={labelEn} required />
      </label>
      <textarea
        id={name}
        rows={rows}
        maxLength={maxLength}
        aria-required="true"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hintId, error ? errorId : undefined)}
        className={cn(textareaClass, "mt-1.5")}
        {...textareaProps}
        {...register(name)}
      />
      <div className="mt-1.5 flex items-start justify-between gap-3">
        <FieldHint id={hintId} className="">
          {hintRw && hintEn ? <Bi rw={hintRw} en={hintEn} /> : null}
        </FieldHint>
        <span
          aria-hidden="true"
          className="ml-auto shrink-0 text-xs tabular-nums leading-relaxed text-subtle"
        >
          {length}/{maxLength}
        </span>
      </div>
      <FieldError id={errorId} message={error?.message} />
    </div>
  );
}
