"use client";

import type { ChangeEvent } from "react";
import { useFormContext, useWatch } from "react-hook-form";

import { Bi } from "@/components/i18n/Bi";
import { DEPARTMENTS } from "@/lib/constants";
import type { FormValues } from "@/lib/form-defaults";
import { cn } from "@/lib/utils";

import {
  FieldError,
  FieldHint,
  FieldLabelText,
  SelectionIndicator,
  describedBy,
} from "./FormPrimitives";

function cardClass(selected: boolean, disabled: boolean): string {
  return cn(
    "flex items-start gap-3 rounded-xl border p-3.5 transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary",
    disabled
      ? "cursor-not-allowed border-line bg-canvas opacity-60"
      : selected
        ? "cursor-pointer border-primary bg-primary-soft"
        : "cursor-pointer border-line-strong bg-surface hover:bg-canvas",
  );
}

/**
 * Step 3 — RTGroup department cards.
 * First choice is required; second choice is optional and must differ from the
 * first choice (the matching card is disabled and selecting the same value as
 * first resets the second choice).
 */
export function StepDepartment() {
  const {
    register,
    control,
    getValues,
    setValue,
    clearErrors,
    formState: { errors },
  } = useFormContext<FormValues>();

  const preferred = useWatch({ control, name: "preferredDepartment" });
  const second = useWatch({ control, name: "secondDepartment" });
  const preferredError = errors.preferredDepartment;
  const secondError = errors.secondDepartment;

  const preferredReg = register("preferredDepartment");

  function handlePreferredChange(event: ChangeEvent<HTMLInputElement>) {
    preferredReg.onChange(event);
    clearErrors("secondDepartment");
    if (getValues("secondDepartment") === event.target.value) {
      setValue("secondDepartment", "");
    }
  }

  return (
    <div className="mt-5 space-y-7">
      <fieldset
        aria-describedby={describedBy(
          "preferredDepartment-hint",
          preferredError ? "preferredDepartment-error" : undefined,
        )}
      >
        <legend className="p-0">
          <FieldLabelText
            rw="Ishami rya mbere wifuza"
            en="First choice department"
            required
          />
        </legend>
        <FieldHint id="preferredDepartment-hint">
          <Bi
            rw="Hitamo ishami wifuza cyane kwigaho muri HSW-2027."
            en="Choose the department you most want to join at HSW-2027."
          />
        </FieldHint>

        <div className="mt-3 space-y-2.5">
          {DEPARTMENTS.map((department) => {
            const selected = preferred === department.id;
            return (
              <label key={department.id} className="relative block">
                <input
                  type="radio"
                  value={department.id}
                  className="peer sr-only"
                  required
                  aria-describedby={describedBy(
                    "preferredDepartment-hint",
                    preferredError ? "preferredDepartment-error" : undefined,
                  )}
                  {...preferredReg}
                  onChange={handlePreferredChange}
                  checked={selected}
                />
                <span className={cardClass(selected, false)}>
                  <SelectionIndicator checked={selected} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-snug text-ink">
                      {department.name}
                    </span>
                    <span className="mt-1 block text-[0.8125rem] leading-relaxed text-muted">
                      {department.description}
                    </span>
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        <FieldError
          id="preferredDepartment-error"
          message={preferredError?.message}
        />
      </fieldset>

      <fieldset
        aria-describedby={describedBy(
          "secondDepartment-hint",
          secondError ? "secondDepartment-error" : undefined,
        )}
      >
        <legend className="p-0">
          <FieldLabelText
            rw="Ishami rya kabiri"
            en="Second choice department"
            optional
          />
        </legend>
        <FieldHint id="secondDepartment-hint">
          <Bi
            rw="Rigomba gutandukana n'irya mbere."
            en="It must be different from your first choice."
          />
        </FieldHint>

        <div className="mt-3 space-y-2.5">
          <label className="relative block">
            <input
              type="radio"
              value=""
              className="peer sr-only"
              aria-describedby={describedBy(
                "secondDepartment-hint",
                secondError ? "secondDepartment-error" : undefined,
              )}
              {...register("secondDepartment")}
              checked={second === ""}
            />
            <span className={cardClass(second === "", false)}>
              <SelectionIndicator checked={second === ""} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold leading-snug text-ink">
                  <Bi rw="Nta rindi shami" en="No second choice" />
                </span>
                <span className="mt-1 block text-[0.8125rem] leading-relaxed text-muted">
                  <Bi
                    rw="Ndashaka ishami rimwe gusa"
                    en="I only want one department"
                  />
                </span>
              </span>
            </span>
          </label>

          {DEPARTMENTS.map((department) => {
            const disabled = preferred === department.id;
            const selected = second === department.id;
            return (
              <label
                key={department.id}
                className={cn("relative block", disabled && "cursor-not-allowed")}
              >
                <input
                  type="radio"
                  value={department.id}
                  disabled={disabled}
                  className="peer sr-only"
                  aria-describedby={describedBy(
                    "secondDepartment-hint",
                    secondError && !disabled ? "secondDepartment-error" : undefined,
                  )}
                  {...register("secondDepartment")}
                  checked={selected}
                />
                <span className={cardClass(selected, disabled)}>
                  <SelectionIndicator checked={selected} disabled={disabled} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-snug text-ink">
                      {department.name}
                    </span>
                    <span className="mt-1 block text-[0.8125rem] leading-relaxed text-muted">
                      {department.description}
                    </span>
                    {disabled ? (
                      <span className="mt-1.5 inline-flex items-center rounded-md border border-line-strong bg-surface px-2 py-0.5 text-[0.6875rem] font-semibold text-muted">
                        <Bi rw="Icya mbere" en="First choice" />
                      </span>
                    ) : null}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        <FieldError id="secondDepartment-error" message={secondError?.message} />
      </fieldset>
    </div>
  );
}
