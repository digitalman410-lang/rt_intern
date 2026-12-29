"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import {
  FieldHint,
  FieldLabelText,
  describedBy,
  inputClass,
} from "@/components/form/FormPrimitives";
import { Bi } from "@/components/i18n/Bi";
import type {
  ApiErrorBody,
  ResumeRequestResponse,
  ResumeVerifyResponse,
} from "@/lib/api-types";
import {
  createLocalDraft,
  sanitizeDraftData,
  saveLocalDraft,
} from "@/lib/draft-storage";
import { isValidPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

/**
 * Inline "resume a saved draft" flow shown on the start screen (replaces the
 * hero/CTA area, no popup):
 *   1. Enter the phone number used on the form → request a 6-digit SMS code.
 *   2. Enter the code → the server links the draft to this device's httpOnly
 *      cookie and returns it; it is saved locally and opened at its saved step.
 */

const PHONE_REQUIRED = "Inomero ya telefone irasabwa / Phone number is required";
const PHONE_INVALID =
  "Inomero ntari yo. Koresha 07XXXXXXXX cyangwa +2507XXXXXXXX / Enter a valid Rwandan number";
const CODE_FORMAT = "Kode igomba kuba imibare 6 / Code must be 6 digits";

interface ResumeError {
  rw: string;
  en: string;
}

function errorFromResponse(status: number, body: ApiErrorBody | null): ResumeError {
  const code = body?.error ?? "";
  const wait = body?.retryAfterSeconds;
  switch (code) {
    case "NOT_FOUND":
      return {
        rw: "Nta fishi yabitswe kuri iyi nomero. Reba neza inomero cyangwa utangire kwiyandikisha bushya.",
        en: "No saved draft was found for this number. Check the number or start a new registration.",
      };
    case "COOLDOWN":
      return {
        rw: `Tegereza amasegonda ${wait ?? 60} mbere yo kongera kohereza kode.`,
        en: `Please wait ${wait ?? 60} seconds before requesting another code.`,
      };
    case "HOURLY_LIMIT":
      return {
        rw: "Wageze ku mubare ntarengwa wo kohereza kode muri iyi saha. Ongera ugerageze nyuma.",
        en: "You have reached the hourly limit for code requests. Please try again later.",
      };
    case "RATE_LIMITED":
      return {
        rw: "Amarangamutima menshi. Ongera ugerageze nyuma gato.",
        en: "Too many requests. Please try again a little later.",
      };
    case "SMS_FAILED":
      return {
        rw: "Ntitwabashije kohereza SMS. Ongera ugerageze.",
        en: "We could not send the SMS. Please try again.",
      };
    case "CODE_INVALID": {
      const left = body?.attemptsRemaining;
      if (typeof left === "number" && left > 0) {
        return {
          rw: `Kode ntiyemewe. Usigaje amahirwe ${left}.`,
          en: `Incorrect code. ${left} ${left === 1 ? "attempt" : "attempts"} left.`,
        };
      }
      return {
        rw: "Kode ntiyemewe. Saba kode nshya.",
        en: "Incorrect code. Request a new code.",
      };
    }
    case "CODE_EXPIRED":
      return {
        rw: "Kode yarangiye. Saba kode nshya.",
        en: "The code has expired. Request a new code.",
      };
    case "CODE_MISSING":
      return {
        rw: "Nta kode iriho. Saba kode nshya.",
        en: "No active code. Request a new code.",
      };
    case "CODE_LOCKED":
      return {
        rw: "Wakoresheje amahirwe yose. Saba kode nshya.",
        en: "Too many wrong attempts. Request a new code.",
      };
    case "INVALID_BODY":
      return {
        rw: "Reba amakuru wanditse.",
        en: "Check what you entered.",
      };
    case "SETUP_REQUIRED":
      return {
        rw: "Sisitemu ntirabona gutegurwa neza. Vugana n'ubuyobozi bwa RTGroup.",
        en: "The system is not set up yet. Please contact the RTGroup organizer.",
      };
    default:
      return status === 0 || status >= 500
        ? {
            rw: "Interineti ntiboneka cyangwa seriveri ntirasubiza. Ongera ugerageze.",
            en: "Network or server problem. Please try again.",
          }
        : {
            rw: "Habaye ikibazo. Ongera ugerageze.",
            en: "Something went wrong. Please try again.",
          };
  }
}

async function postJson<T>(
  url: string,
  payload: unknown,
): Promise<{ ok: boolean; status: number; body: T | ApiErrorBody | null }> {
  try {
    const response = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return {
      ok: response.ok,
      status: response.status,
      body: body as T | ApiErrorBody | null,
    };
  } catch {
    return { ok: false, status: 0, body: null };
  }
}

const primaryButtonClass =
  "inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-white shadow-card transition-[background-color,transform,opacity] duration-150 ease-out hover:bg-primary-hover active:scale-[0.985] active:bg-primary-active disabled:cursor-wait disabled:opacity-70";
const secondaryButtonClass =
  "inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-ink transition-colors duration-150 hover:bg-canvas active:bg-line/40 disabled:cursor-not-allowed disabled:opacity-60";
const textButtonClass =
  "inline-flex min-h-11 items-center text-[0.8125rem] font-semibold text-muted underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:text-primary hover:decoration-primary disabled:opacity-60";

export function ResumePanel({ onExit }: { onExit: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"request" | "resend" | "verify" | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<ResumeError | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [sent, setSent] = useState<{
    maskedPhone: string;
    expiresInMinutes: number;
    remainingSends: number;
  } | null>(null);
  const [resendNotice, setResendNotice] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const phoneRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  // Move focus to the active field when the panel opens or switches step.
  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
    else phoneRef.current?.focus();
  }, [step]);

  // Tick the resend cooldown once per second while active.
  const cooling = cooldown > 0;
  useEffect(() => {
    if (!cooling) return;
    const id = window.setInterval(() => {
      setCooldown((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooling]);

  async function requestCode(isResend: boolean) {
    if (busy || opening) return;
    setError(null);
    setFieldError(null);
    setResendNotice(false);

    const trimmed = phone.trim();
    if (trimmed === "") {
      setFieldError(PHONE_REQUIRED);
      phoneRef.current?.focus();
      return;
    }
    if (!isValidPhone(trimmed)) {
      setFieldError(PHONE_INVALID);
      phoneRef.current?.focus();
      return;
    }

    setBusy(isResend ? "resend" : "request");
    const response = await postJson<ResumeRequestResponse>(
      "/api/draft/resume/request",
      { phone: trimmed },
    );
    setBusy(null);

    const body = response.body;
    if (!response.ok || !body || !("maskedPhone" in body)) {
      const errBody = body && "error" in body ? body : null;
      setError(errorFromResponse(response.status, errBody));
      if (errBody?.error === "COOLDOWN" && typeof errBody.retryAfterSeconds === "number") {
        setCooldown(errBody.retryAfterSeconds);
      }
      return;
    }

    setSent({
      maskedPhone: body.maskedPhone,
      expiresInMinutes: body.expiresInMinutes,
      remainingSends: body.remainingSends,
    });
    setCooldown(body.cooldownSeconds);
    setCode("");
    if (isResend) {
      setResendNotice(true);
      codeRef.current?.focus();
    } else {
      setStep("code");
    }
  }

  function handlePhoneSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void requestCode(false);
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || opening) return;
    setError(null);
    setFieldError(null);
    setResendNotice(false);

    const cleanCode = code.replace(/\D/g, "");
    if (!/^\d{6}$/.test(cleanCode)) {
      setFieldError(CODE_FORMAT);
      codeRef.current?.focus();
      return;
    }

    setBusy("verify");
    const response = await postJson<ResumeVerifyResponse>(
      "/api/draft/resume/verify",
      { phone: phone.trim(), code: cleanCode },
    );

    const body = response.body;
    if (!response.ok || !body || !("draft" in body)) {
      setBusy(null);
      const errBody = body && "error" in body ? body : null;
      setError(errorFromResponse(response.status, errBody));
      return;
    }

    setOpening(true);
    const draft = body.draft;
    const cleaned = sanitizeDraftData(draft.data);
    saveLocalDraft(
      createLocalDraft(cleaned, draft.currentStep, {
        version: draft.version,
        updatedAt: draft.updatedAt,
      }),
    );
    router.push(
      draft.currentStep > 1 ? `/register?step=${draft.currentStep}` : "/register",
    );
  }

  function changeNumber() {
    setStep("phone");
    setCode("");
    setError(null);
    setFieldError(null);
    setResendNotice(false);
  }

  const phoneDescribedBy = describedBy(
    "resume-phone-hint",
    fieldError && step === "phone" ? "resume-phone-error" : undefined,
    error && step === "phone" ? "resume-error" : undefined,
  );
  const codeDescribedBy = describedBy(
    "resume-code-hint",
    fieldError && step === "code" ? "resume-code-error" : undefined,
    error && step === "code" ? "resume-error" : undefined,
  );

  return (
    <section
      aria-labelledby="resume-heading"
      className="flex flex-1 flex-col justify-center py-4"
    >
      <div>
        <h1
          id="resume-heading"
          tabIndex={-1}
          className="text-[1.625rem] font-bold leading-[1.15] tracking-tight text-ink outline-none"
        >
          <span lang="rw">Komeza ifishi yabitswe</span>{" "}
          <span aria-hidden="true" className="font-normal text-subtle">
            /
          </span>{" "}
          <span lang="en" className="text-primary">
            Resume a saved draft
          </span>
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          <Bi
            rw="Andika inomero ya telefone wakoresheje ubwo wandikaga ifishi. Tuzakoherereza kode ngufi kuri SMS."
            en="Enter the phone number you used when filling the form. We will text you a short code."
          />
        </p>
      </div>

      {step === "phone" ? (
        <form noValidate onSubmit={handlePhoneSubmit} className="mt-5">
          <label htmlFor="resume-phone" className="block">
            <FieldLabelText rw="Inomero ya telefone" en="Phone number" required />
          </label>
          <input
            ref={phoneRef}
            id="resume-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0788 123 456"
            maxLength={24}
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
              if (fieldError) setFieldError(null);
            }}
            aria-required="true"
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={phoneDescribedBy}
            className={cn(inputClass, "mt-1.5")}
          />
          <FieldHint id="resume-phone-hint">
            <Bi rw="Urugero: 0788 123 456" en="Example: 0788 123 456" />
          </FieldHint>
          {fieldError && step === "phone" ? (
            <p
              id="resume-phone-error"
              role="alert"
              className="mt-1.5 text-[0.8125rem] font-medium leading-snug text-danger"
            >
              {fieldError}
            </p>
          ) : null}
          {error && step === "phone" ? (
            <div
              id="resume-error"
              role="alert"
              className="mt-3 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-3 text-[0.8125rem] leading-relaxed text-danger"
            >
              <Bi rw={error.rw} en={error.en} />
            </div>
          ) : null}

          <div className="mt-5 space-y-2">
            <button type="submit" disabled={busy !== null} className={primaryButtonClass}>
              <span className="flex flex-col items-center">
                <span lang="rw" className="text-sm font-semibold leading-tight text-white">
                  {busy === "request" ? "Turahereza…" : "Ohereza kode"}
                </span>
                <span lang="en" className="mt-0.5 text-xs font-medium leading-tight text-white/85">
                  {busy === "request" ? "Sending…" : "Send code"}
                </span>
              </span>
            </button>
            <button type="button" onClick={onExit} className={secondaryButtonClass}>
              <span className="flex flex-col items-center">
                <span lang="rw" className="text-sm font-semibold leading-tight text-ink">
                  Subira inyuma
                </span>
                <span lang="en" className="mt-0.5 text-xs font-medium leading-tight text-muted">
                  Back
                </span>
              </span>
            </button>
          </div>
        </form>
      ) : (
        <form noValidate onSubmit={handleVerify} className="mt-5">
          <div
            role="status"
            className="rounded-xl border border-primary/20 bg-primary-soft px-3.5 py-3 text-[0.8125rem] leading-relaxed text-ink"
          >
            <p className="font-semibold">
              {resendNotice ? (
                <Bi rw="Kode nshya yoherejwe." en="A new code has been sent." />
              ) : (
                <Bi rw="Kode yoherejwe kuri SMS." en="A code has been sent by SMS." />
              )}
            </p>
            {sent ? (
              <>
                <p className="mt-1 text-muted">
                  <span lang="rw">
                    Kuri {sent.maskedPhone}. Irangira mu minota {sent.expiresInMinutes}.
                  </span>{" "}
                  <span lang="en">
                    To {sent.maskedPhone}. It expires in {sent.expiresInMinutes} minutes.
                  </span>
                </p>
                <p className="mt-1 text-xs text-muted">
                  <Bi
                    rw={`Usigaje amahirwe yo kohereza kode: ${sent.remainingSends}`}
                    en={`Code sends left this hour: ${sent.remainingSends}`}
                  />
                </p>
              </>
            ) : null}
          </div>

          <label htmlFor="resume-code" className="mt-4 block">
            <FieldLabelText rw="Kode ya SMS" en="SMS code" required />
          </label>
          <input
            ref={codeRef}
            id="resume-code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            value={code}
            onChange={(event) => {
              setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
              if (fieldError) setFieldError(null);
            }}
            aria-required="true"
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={codeDescribedBy}
            className={cn(inputClass, "mt-1.5 tracking-[0.35em]")}
          />
          <FieldHint id="resume-code-hint">
            <Bi
              rw="Imibare 6 yoherejwe kuri telefone yawe"
              en="6 digits sent to your phone"
            />
          </FieldHint>
          {fieldError && step === "code" ? (
            <p
              id="resume-code-error"
              role="alert"
              className="mt-1.5 text-[0.8125rem] font-medium leading-snug text-danger"
            >
              {fieldError}
            </p>
          ) : null}
          {error && step === "code" ? (
            <div
              id="resume-error"
              role="alert"
              className="mt-3 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-3 text-[0.8125rem] leading-relaxed text-danger"
            >
              <Bi rw={error.rw} en={error.en} />
            </div>
          ) : null}

          <div className="mt-5 space-y-2">
            <button
              type="submit"
              disabled={busy !== null || opening}
              className={primaryButtonClass}
            >
              <span className="flex flex-col items-center">
                <span lang="rw" className="text-sm font-semibold leading-tight text-white">
                  {opening
                    ? "Turafungura ifishi…"
                    : busy === "verify"
                      ? "Turagenzura…"
                      : "Emeza kode"}
                </span>
                <span lang="en" className="mt-0.5 text-xs font-medium leading-tight text-white/85">
                  {opening
                    ? "Opening your draft…"
                    : busy === "verify"
                      ? "Checking…"
                      : "Verify code"}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => void requestCode(true)}
              disabled={busy !== null || opening || cooldown > 0}
              className={secondaryButtonClass}
            >
              <span className="flex flex-col items-center">
                <span lang="rw" className="text-sm font-semibold leading-tight text-ink">
                  {cooldown > 0
                    ? `Ongera wohereze (${cooldown}s)`
                    : busy === "resend"
                      ? "Turahereza…"
                      : "Ongera wohereze kode"}
                </span>
                <span lang="en" className="mt-0.5 text-xs font-medium leading-tight text-muted">
                  {cooldown > 0
                    ? `Resend code (${cooldown}s)`
                    : busy === "resend"
                      ? "Sending…"
                      : "Resend code"}
                </span>
              </span>
            </button>
          </div>

          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4">
            <button type="button" onClick={changeNumber} className={textButtonClass}>
              <Bi rw="Hindura inomero" en="Change number" />
            </button>
            <button type="button" onClick={onExit} className={textButtonClass}>
              <Bi rw="Reka" en="Cancel" />
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
