"use client";

import { useFormContext, useWatch } from "react-hook-form";

import {
  FIELD_MAX_LENGTH,
  LEVELS,
  getAcademicYearOptions,
} from "@/lib/constants";
import type { FormValues } from "@/lib/form-defaults";
import { cn } from "@/lib/utils";

import { TextField } from "./Fields";
import {
  FieldError,
  FieldLabelText,
  describedBy,
  selectClass,
} from "./FormPrimitives";

const ACADEMIC_YEAR_PATTERN = /^\d{4}-\d{4}$/;

const PHONE_HINT_RW = "Koresha 07XXXXXXXX cyangwa +2507XXXXXXXX";
const PHONE_HINT_EN = "Use 07XXXXXXXX or +2507XXXXXXXX";

/** Step 2 — Academic: school, level, option, year and supervisor. */
export function StepAcademic() {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<FormValues>();

  const level = useWatch({ control, name: "level" });
  const academicYear = useWatch({ control, name: "academicYear" });
  const levelError = errors.level;
  const yearError = errors.academicYear;

  const baseYears = getAcademicYearOptions();
  const yearOptions =
    academicYear &&
    ACADEMIC_YEAR_PATTERN.test(academicYear) &&
    !baseYears.includes(academicYear)
      ? [academicYear, ...baseYears].sort()
      : baseYears;

  return (
    <div className="mt-5 space-y-5">
      <TextField
        name="schoolName"
        labelRw="Izina ry'ishuri"
        labelEn="School name"
        type="text"
        autoComplete="organization"
        placeholder="IPRC Kigali"
        maxLength={FIELD_MAX_LENGTH.schoolName}
      />

      <fieldset aria-describedby={levelError ? "level-error" : undefined}>
        <legend className="p-0">
          <FieldLabelText rw="Urwego wiga" en="Level of study" required />
        </legend>
        <div className="mt-1.5 grid grid-cols-2 gap-2.5">
          {LEVELS.map((option) => {
            const selected = level === option;
            return (
              <label key={option} className="relative block cursor-pointer">
                <input
                  type="radio"
                  value={option}
                  className="peer sr-only"
                  required
                  aria-describedby={levelError ? "level-error" : undefined}
                  {...register("level")}
                  checked={selected}
                />
                <span
                  className={cn(
                    "flex min-h-12 cursor-pointer items-center justify-center rounded-xl border px-3 py-2.5 text-base font-bold transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary",
                    selected
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-line-strong bg-surface text-ink hover:bg-canvas",
                  )}
                >
                  {option}
                </span>
              </label>
            );
          })}
        </div>
        <FieldError id="level-error" message={levelError?.message} />
      </fieldset>

      <TextField
        name="option"
        labelRw="Ishami wiga mu ishuri"
        labelEn="School option (trade)"
        type="text"
        placeholder="Software Development"
        maxLength={FIELD_MAX_LENGTH.option}
        hintRw="Urugero: Software Development, Accounting…"
        hintEn="e.g. Software Development, Accounting…"
      />

      <div>
        <label htmlFor="academicYear" className="block">
          <FieldLabelText rw="Umwaka w'amashuri" en="Academic year" required />
        </label>
        <div className="relative mt-1.5">
          <select
            id="academicYear"
            aria-required="true"
            aria-invalid={yearError ? true : undefined}
            aria-describedby={describedBy(yearError ? "academicYear-error" : undefined)}
            className={selectClass}
            {...register("academicYear")}
            value={academicYear ?? ""}
          >
            <option value="">Hitamo umwaka / Choose year</option>
            {yearOptions.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </div>
        <FieldError id="academicYear-error" message={yearError?.message} />
      </div>

      <TextField
        name="supervisorName"
        labelRw="Amazina y'umurezi"
        labelEn="Supervisor's name"
        type="text"
        autoComplete="off"
        placeholder="Uwimana Jean"
        maxLength={FIELD_MAX_LENGTH.supervisorName}
        hintRw="Ushinzwe mu ishuri cyangwa umwarimu ukuyobora"
        hintEn="Your school supervisor or trainer"
      />

      <TextField
        name="supervisorPhone"
        labelRw="Nimero ya telefone y'umurezi"
        labelEn="Supervisor's phone number"
        type="tel"
        inputMode="tel"
        autoComplete="off"
        placeholder="07XX XXX XXX"
        maxLength={FIELD_MAX_LENGTH.supervisorPhone}
        hintRw={PHONE_HINT_RW}
        hintEn={PHONE_HINT_EN}
      />
    </div>
  );
}
