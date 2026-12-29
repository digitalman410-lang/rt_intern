"use client";

import type { ChangeEvent } from "react";
import { useFormContext, useWatch } from "react-hook-form";

import { Bi } from "@/components/i18n/Bi";
import { FIELD_MAX_LENGTH, GENDER_OPTIONS } from "@/lib/constants";
import type { FormValues } from "@/lib/form-defaults";
import { cn } from "@/lib/utils";

import { TextField } from "./Fields";
import { FieldError, FieldLabelText } from "./FormPrimitives";

const TODAY_ISO = new Date().toISOString().slice(0, 10);

const PHONE_HINT_RW = "Koresha 07XXXXXXXX";
const PHONE_HINT_EN = "Use 07XXXXXXXX";

function radioCardClass(selected: boolean): string {
  return cn(
    "flex min-h-12 cursor-pointer items-center justify-center rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary",
    selected
      ? "border-primary bg-primary-soft text-primary"
      : "border-line-strong bg-surface text-ink hover:bg-canvas",
  );
}

/** Step 1 — Student: personal details and contact information. */
export function StepPersonal() {
  const {
    register,
    control,
    clearErrors,
    formState: { errors },
  } = useFormContext<FormValues>();

  const gender = useWatch({ control, name: "gender" });
  const sameAsPhone = useWatch({ control, name: "whatsappSameAsPhone" });
  const genderError = errors.gender;
  const sameAsPhoneReg = register("whatsappSameAsPhone");

  function handleSameAsPhoneChange(event: ChangeEvent<HTMLInputElement>) {
    sameAsPhoneReg.onChange(event);
    if (event.target.checked) clearErrors("whatsapp");
  }

  return (
    <div className="mt-5 space-y-5">
      <TextField
        name="fullName"
        labelRw="Amazina yombi"
        labelEn="Full name"
        type="text"
        autoComplete="name"
        placeholder="Uwase Aline"
        maxLength={FIELD_MAX_LENGTH.fullName}
      />

      <TextField
        name="dateOfBirth"
        labelRw="Itariki y'amavuko"
        labelEn="Date of birth"
        type="date"
        autoComplete="bday"
        min="1940-01-01"
        max={TODAY_ISO}
      />

      <fieldset aria-describedby={genderError ? "gender-error" : undefined}>
        <legend className="p-0">
          <FieldLabelText rw="Igitsina" en="Gender" required />
        </legend>
        <div className="mt-1.5 grid grid-cols-2 gap-2.5">
          {GENDER_OPTIONS.map((option) => {
            const selected = gender === option.value;
            return (
              <label key={option.value} className="relative block cursor-pointer">
                <input
                  type="radio"
                  value={option.value}
                  className="peer sr-only"
                  required
                  aria-describedby={genderError ? "gender-error" : undefined}
                  {...register("gender")}
                  checked={selected}
                />
                <span className={radioCardClass(selected)}>
                  <Bi rw={option.rw} en={option.en} />
                </span>
              </label>
            );
          })}
        </div>
        <FieldError id="gender-error" message={genderError?.message} />
      </fieldset>

      <TextField
        name="phone"
        labelRw="Nimero ya telefone"
        labelEn="Phone number"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="07XXXXXXXX"
        maxLength={FIELD_MAX_LENGTH.phone}
        hintRw={PHONE_HINT_RW}
        hintEn={PHONE_HINT_EN}
      />

      <TextField
        name="parentGuardianName"
        labelRw="Amazina y'umubyeyi"
        labelEn="Parent/guardian name"
        type="text"
        autoComplete="name"
        placeholder="Uwase Aline"
        maxLength={FIELD_MAX_LENGTH.parentGuardianName}
      />

      <TextField
        name="parentGuardianPhone"
        labelRw="Nimero y'umubyeyi"
        labelEn="Parent/guardian phone number"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="07XXXXXXXX"
        maxLength={FIELD_MAX_LENGTH.parentGuardianPhone}
        hintRw={PHONE_HINT_RW}
        hintEn={PHONE_HINT_EN}
      />

      <div>
        <label
          htmlFor="whatsappSameAsPhone"
          className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg py-1.5"
        >
          <input
            id="whatsappSameAsPhone"
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
            {...sameAsPhoneReg}
            onChange={handleSameAsPhoneChange}
          />
          <span className="text-sm font-medium leading-snug text-ink">
            <Bi
              rw="Telefone ya WhatsApp ni imwe n'iyi hejuru"
              en="WhatsApp number is the same as the phone number above"
            />
          </span>
        </label>
        <FieldError
          id="whatsappSameAsPhone-error"
          message={errors.whatsappSameAsPhone?.message}
        />
      </div>

      {!sameAsPhone ? (
        <TextField
          name="whatsapp"
          labelRw="Nimero ya WhatsApp"
          labelEn="WhatsApp number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="07XXXXXXXX"
          maxLength={FIELD_MAX_LENGTH.whatsapp}
          hintRw={PHONE_HINT_RW}
          hintEn={PHONE_HINT_EN}
        />
      ) : null}

      <TextField
        name="email"
        labelRw="Imeri (email)"
        labelEn="Email address"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="urugero@email.com"
        maxLength={FIELD_MAX_LENGTH.email}
      />

      <TextField
        name="residence"
        labelRw="Aho utuye"
        labelEn="Place of residence"
        type="text"
        autoComplete="address-level2"
        placeholder="Kimironko, Kigali"
        maxLength={FIELD_MAX_LENGTH.residence}
      />
    </div>
  );
}
