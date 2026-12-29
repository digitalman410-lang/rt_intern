"use client";

import { useState, type FormEvent } from "react";

import { FieldError } from "@/components/form/FormPrimitives";
import { Bi } from "@/components/i18n/Bi";
import type {
  ApiErrorBody,
  RegistrationResponse,
  RegistrationSnapshot,
} from "@/lib/api-types";
import { normalizePhone } from "@/lib/phone";

import { cardClass, inputClass, labelClass, primaryButtonClass } from "./ui";

const MSG_REQUIRED = "Kirasabwa / Required";
const MSG_PHONE =
  "Inomero ntari yo. Koresha 07XXXXXXXX cyangwa +2507XXXXXXXX / Enter a valid Rwandan number";
const MSG_NOT_FOUND =
  "Nta yandikishwa ibonetse kuri iyi nimero na telefone / No registration found for that number and phone";

interface FieldErrors {
  regNumber?: string;
  phone?: string;
}

/**
 * Registration number + phone lookup. Used by `/status` and `/payment` when
 * the browser has no valid `hsw_reg` access cookie yet. A successful lookup
 * returns the snapshot and sets the signed cookie on the server response.
 */
export function RegistrationLookupForm({
  initialRegNumber = "",
  onFound,
}: {
  initialRegNumber?: string;
  onFound: (registration: RegistrationSnapshot) => void;
}) {
  const [regNumber, setRegNumber] = useState(initialRegNumber);
  const [phone, setPhone] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const trimmedReg = regNumber.trim().toUpperCase();
    const errors: FieldErrors = {};
    if (!trimmedReg) errors.regNumber = MSG_REQUIRED;
    if (!phone.trim()) errors.phone = MSG_REQUIRED;
    else if (!normalizePhone(phone)) errors.phone = MSG_PHONE;

    setFieldErrors(errors);
    setFormError(null);
    if (errors.regNumber || errors.phone) return;

    setSubmitting(true);
    try {
      const response = await fetch("/api/registrations/lookup", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regNumber: trimmedReg, phone }),
      });
      const json = (await response.json().catch(() => null)) as
        | RegistrationResponse
        | ApiErrorBody
        | null;

      if (response.ok && json && json.ok) {
        onFound(json.registration);
        return;
      }

      const errorBody = json && json.ok === false ? json : null;
      if (response.status === 404) {
        setFormError(MSG_NOT_FOUND);
      } else if (response.status === 429) {
        const seconds = errorBody?.retryAfterSeconds ?? 60;
        setFormError(
          `Abasabye ari benshi. Ongera ugerageze nyuma ya ${seconds} amasegonda. / Too many attempts. Try again in ${seconds} seconds.`,
        );
      } else if (response.status === 400 && errorBody?.fieldErrors) {
        const next: FieldErrors = {};
        if (errorBody.fieldErrors.regNumber) next.regNumber = errorBody.fieldErrors.regNumber;
        if (errorBody.fieldErrors.phone) next.phone = errorBody.fieldErrors.phone;
        if (next.regNumber || next.phone) setFieldErrors(next);
        else setFormError("Reba amakuru winjije. / Check the information you entered.");
      } else if (response.status === 503 && errorBody?.error === "SETUP_REQUIRED") {
        setFormError(
          errorBody.message
            ? `Sisitemu ntabwo yiteguye / Setup required: ${errorBody.message}`
            : "Sisitemu ntabwo yiteguye / Setup required",
        );
      } else {
        setFormError(
          "Ntibishoboka kubona iyandikishwa. Ongera ugerageze. / Could not load the registration. Please try again.",
        );
      }
    } catch {
      setFormError(
        "Ntibishoboka kugera kuri seriveri. Ongera ugerageze. / Could not reach the server. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className={cardClass} aria-labelledby="lookup-heading">
      <h2 id="lookup-heading" className="text-base font-bold leading-snug text-ink">
        <Bi rw="Shakisha iyandikishwa yawe" en="Find your registration" />
      </h2>
      <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-muted">
        <Bi
          rw="Injiza nimero y'iyandikishwa n'inomero ya telefone wakoresheje mu ifishi."
          en="Enter your registration number and the phone number you used on the form."
        />
      </p>

      <form noValidate onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label htmlFor="lookup-regNumber" className={labelClass}>
            <Bi rw="Nimero y'iyandikishwa" en="Registration number" />
            <span aria-hidden="true" className="ml-1 text-danger">
              *
            </span>
          </label>
          <input
            id="lookup-regNumber"
            name="regNumber"
            type="text"
            value={regNumber}
            onChange={(event) => setRegNumber(event.target.value)}
            placeholder="HSW-2027-0001"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={40}
            required
            aria-invalid={fieldErrors.regNumber ? true : undefined}
            aria-describedby={fieldErrors.regNumber ? "lookup-regNumber-error" : undefined}
            className={`${inputClass} mt-1.5 uppercase placeholder:normal-case`}
          />
          <FieldError id="lookup-regNumber-error" message={fieldErrors.regNumber} />
        </div>

        <div>
          <label htmlFor="lookup-phone" className={labelClass}>
            <Bi rw="Telefone" en="Phone number" />
            <span aria-hidden="true" className="ml-1 text-danger">
              *
            </span>
          </label>
          <input
            id="lookup-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="0788 123 456"
            maxLength={24}
            required
            aria-invalid={fieldErrors.phone ? true : undefined}
            aria-describedby={fieldErrors.phone ? "lookup-phone-error" : undefined}
            className={`${inputClass} mt-1.5`}
          />
          <FieldError id="lookup-phone-error" message={fieldErrors.phone} />
        </div>

        {formError ? (
          <div
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger-soft p-3.5 text-sm font-medium leading-relaxed text-danger"
          >
            {formError}
          </div>
        ) : null}

        <button type="submit" disabled={submitting} className={primaryButtonClass}>
          {submitting ? (
            <Bi rw="Turakora…" en="Checking…" />
          ) : (
            <Bi rw="Reba status" en="Check status" />
          )}
        </button>
      </form>
    </section>
  );
}
