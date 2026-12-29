"use client";

import type { ChangeEvent } from "react";
import { useFormContext, useWatch } from "react-hook-form";

import { Bi } from "@/components/i18n/Bi";
import { FIELD_MAX_LENGTH, YES_NO_OPTIONS, type YesNo } from "@/lib/constants";
import type { FormValues } from "@/lib/form-defaults";
import { cn } from "@/lib/utils";

import { TextAreaField } from "./Fields";
import { FieldError, FieldLabelText } from "./FormPrimitives";

type YesNoFieldName = "hasProjects" | "hasInternship" | "readyForPractical";

function YesNoField({
  name,
  labelRw,
  labelEn,
  onSelect,
}: {
  name: YesNoFieldName;
  labelRw: string;
  labelEn: string;
  onSelect?: (value: YesNo) => void;
}) {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<FormValues>();
  const value = useWatch({ control, name });
  const error = errors[name];
  const fieldReg = register(name);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    fieldReg.onChange(event);
    onSelect?.(event.target.value as YesNo);
  }

  return (
    <fieldset aria-describedby={error ? `${name}-error` : undefined}>
      <legend className="p-0">
        <FieldLabelText rw={labelRw} en={labelEn} required />
      </legend>
      <div className="mt-1.5 grid grid-cols-2 gap-2.5">
        {YES_NO_OPTIONS.map((option) => {
          const selected = value === option.value;
          return (
            <label key={option.value} className="relative block cursor-pointer">
              <input
                type="radio"
                value={option.value}
                className="peer sr-only"
                required
                aria-describedby={error ? `${name}-error` : undefined}
                {...fieldReg}
                onChange={handleChange}
                checked={selected}
              />
              <span
                className={cn(
                  "flex min-h-12 cursor-pointer items-center justify-center rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary",
                  selected
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-line-strong bg-surface text-ink hover:bg-canvas",
                )}
              >
                <Bi rw={option.rw} en={option.en} />
              </span>
            </label>
          );
        })}
      </div>
      <FieldError id={`${name}-error`} message={error?.message} />
    </fieldset>
  );
}

/** Step 4 — Practical skills, projects, internship and motivation. */
export function StepPractical() {
  const { control, setValue, clearErrors } = useFormContext<FormValues>();
  const hasProjects = useWatch({ control, name: "hasProjects" });

  function handleHasProjects(value: YesNo) {
    if (value === "OYA") {
      setValue("projectsDescription", "");
      clearErrors("projectsDescription");
    }
  }

  return (
    <div className="mt-5 space-y-5">
      <YesNoField
        name="hasProjects"
        labelRw="Waba warigeze gukora umushinga cyangwa project?"
        labelEn="Have you done any project(s) before?"
        onSelect={handleHasProjects}
      />

      {hasProjects === "YEGO" ? (
        <TextAreaField
          name="projectsDescription"
          labelRw="Sobanura umushinga wakoze"
          labelEn="Describe the project(s) you have done"
          hintRw="Andika muri rusobe ibyo wakoze n'icyo wize."
          hintEn="Briefly describe what you built and what you learned."
          maxLength={FIELD_MAX_LENGTH.projectsDescription}
          rows={3}
        />
      ) : null}

      <TextAreaField
        name="currentSkills"
        labelRw="Ubumenyi n'ubushobozi usanzwe ufite"
        labelEn="Skills you already have"
        hintRw="Urugero: gutunganya mudasobwa, Word, Excel, gucapa"
        hintEn="e.g. computer repair, Word, Excel, graphic design"
        maxLength={FIELD_MAX_LENGTH.currentSkills}
        rows={3}
      />

      <YesNoField
        name="hasInternship"
        labelRw="Waba warigeze gukora stage cyangwa akazi gakorerwa mu kigo?"
        labelEn="Have you done an internship or practical training?"
      />

      <TextAreaField
        name="desiredSkills"
        labelRw="Ubumenyi ushaka kwiga muri HSW-2027"
        labelEn="Skills you want to learn at HSW-2027"
        hintRw="Urugero: networking, web development, electronics"
        hintEn="e.g. networking, web development, electronics"
        maxLength={FIELD_MAX_LENGTH.desiredSkills}
        rows={3}
      />

      <TextAreaField
        name="motivation"
        labelRw="Kuki ushaka kwitabira HSW-2027?"
        labelEn="Why do you want to join HSW-2027?"
        hintRw="Andika muri rusobe impamvu ushaka kwitabira HSW-2027."
        hintEn="Briefly explain why you want to join HSW-2027."
        maxLength={FIELD_MAX_LENGTH.motivation}
        rows={3}
      />

      <YesNoField
        name="readyForPractical"
        labelRw="Witeguye gukora imyitozo y'ikoranabuhanga?"
        labelEn="Ready for hands-on practical sessions?"
      />
    </div>
  );
}
