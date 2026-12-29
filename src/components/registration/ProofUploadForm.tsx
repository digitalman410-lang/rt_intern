"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { FieldError } from "@/components/form/FormPrimitives";
import { Bi } from "@/components/i18n/Bi";
import type {
  ApiErrorBody,
  RegistrationResponse,
  RegistrationSnapshot,
} from "@/lib/api-types";
import {
  PROOF_ALLOWED_MIME_TYPES,
  PROOF_FILE_INPUT_ACCEPT,
  PROOF_MAX_BYTES,
} from "@/lib/constants";

import {
  cardClass,
  formatBytes,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "./ui";

const MSG_TRANSACTION_ID = "Andika nimero y'ubwishyu (Transaction ID) / Enter the MoMo transaction ID";
const MSG_TRANSACTION_ID_LENGTH =
  "Nimero y'ubwishyu igomba kuba inyuguti 4–64 / Transaction ID must be 4–64 characters";
const MSG_TRANSACTION_ID_INVALID =
  "Nimero y'ubwishyu irimo inyuguti zitemewe / Transaction ID contains invalid characters";
const MSG_TRANSACTION_ID_DUPLICATE =
  "Iyi nimero y'ubwishyu yamaze gukoreshwa / This transaction ID has already been used";
const MSG_PROOF_REQUIRED =
  "Ohereza ifoto cyangwa PDF y'icyemezo cy'ubwishyu / Upload a photo or PDF of your payment proof";
const MSG_PROOF_TOO_LARGE = "Fayilo ni nini cyane (max 2 MB) / File is too large (max 2 MB)";
const MSG_PROOF_TYPE = "Emeza gusa JPG, PNG cyangwa PDF / Only JPG, PNG or PDF files are accepted";
const MSG_PROOF_EMPTY = "Fayilo irandikwamo nta kintu / The selected file is empty";

const TRANSACTION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const ALLOWED_EXTENSION = /\.(jpe?g|png|pdf)$/i;

interface ProofErrors {
  transactionId?: string;
  file?: string;
  form?: string;
}

function validateTransactionId(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return MSG_TRANSACTION_ID;
  if (trimmed.length < 4 || trimmed.length > 64) return MSG_TRANSACTION_ID_LENGTH;
  if (!TRANSACTION_PATTERN.test(trimmed)) return MSG_TRANSACTION_ID_INVALID;
  return undefined;
}

function validateFile(file: File | null): string | undefined {
  if (!file) return MSG_PROOF_REQUIRED;
  if (file.size === 0) return MSG_PROOF_EMPTY;
  if (file.size > PROOF_MAX_BYTES) return MSG_PROOF_TOO_LARGE;
  const typeAllowed =
    (PROOF_ALLOWED_MIME_TYPES as readonly string[]).includes(file.type) ||
    file.type === "image/jpg" ||
    file.type === "";
  const extensionAllowed = ALLOWED_EXTENSION.test(file.name);
  if (!typeAllowed && !extensionAllowed) return MSG_PROOF_TYPE;
  return undefined;
}

/**
 * Mobile Money proof form: MoMo transaction ID + JPG/PNG/PDF file (max 2 MB).
 * Sends multipart/form-data to `POST /api/registrations/[regNumber]/proof`.
 */
export function ProofUploadForm({
  registration,
  onSubmitted,
  onUnauthorized,
}: {
  registration: RegistrationSnapshot;
  onSubmitted: (updated: RegistrationSnapshot) => void;
  onUnauthorized?: () => void;
}) {
  const [transactionId, setTransactionId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<ProofErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resubmission = Boolean(registration.payment.rejectionReason);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    setFile(selected);
    setErrors((previous) => ({
      ...previous,
      file: selected ? validateFile(selected) : undefined,
      form: undefined,
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const transactionError = validateTransactionId(transactionId);
    const fileError = validateFile(file);
    if (transactionError || fileError) {
      setErrors({ transactionId: transactionError, file: fileError });
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("transactionId", transactionId.trim());
      formData.append("file", file as File);

      const response = await fetch(
        `/api/registrations/${encodeURIComponent(registration.regNumber)}/proof`,
        {
          method: "POST",
          credentials: "same-origin",
          body: formData,
        },
      );
      const json = (await response.json().catch(() => null)) as
        | RegistrationResponse
        | ApiErrorBody
        | null;

      if (response.ok && json && json.ok) {
        onSubmitted(json.registration);
        return;
      }

      const errorBody = json && json.ok === false ? json : null;
      if (response.status === 401) {
        if (onUnauthorized) {
          onUnauthorized();
        } else {
          setErrors({
            form: "Uruhushya rwarangiye. Ongera winjize nimero na telefone. / Access expired. Please look up your registration again.",
          });
        }
        return;
      }
      if (response.status === 429) {
        const seconds = errorBody?.retryAfterSeconds ?? 60;
        setErrors({
          form: `Abasabye ari benshi. Ongera ugerageze nyuma ya ${seconds} amasegonda. / Too many attempts. Try again in ${seconds} seconds.`,
        });
        return;
      }
      if (errorBody?.error === "DUPLICATE_TRANSACTION_ID") {
        setErrors({ transactionId: MSG_TRANSACTION_ID_DUPLICATE });
        return;
      }
      if (response.status === 413 || errorBody?.error === "FILE_TOO_LARGE") {
        setErrors({ file: MSG_PROOF_TOO_LARGE });
        return;
      }
      if (errorBody?.error === "UNSUPPORTED_FILE_TYPE") {
        setErrors({ file: MSG_PROOF_TYPE });
        return;
      }
      if (errorBody?.error === "PROOF_EMPTY") {
        setErrors({ file: MSG_PROOF_EMPTY });
        return;
      }
      if (errorBody?.error === "PROOF_REQUIRED") {
        setErrors({ file: MSG_PROOF_REQUIRED });
        return;
      }
      if (response.status === 400 && errorBody?.fieldErrors) {
        setErrors({
          transactionId: errorBody.fieldErrors.transactionId,
          file: errorBody.fieldErrors.file,
        });
        return;
      }
      if (response.status === 409) {
        setErrors({
          form: "Iyi yandikishwa ntikiri mu miterere ikeneye icyemezo cy'ubwishyu. Ongera ufungure paji ya status. / This registration is not awaiting a payment proof. Refresh your status page.",
        });
        return;
      }
      if (response.status === 503 && errorBody?.error === "SETUP_REQUIRED") {
        setErrors({
          form: errorBody.message
            ? `Sisitemu ntabwo yiteguye / Setup required: ${errorBody.message}`
            : "Sisitemu ntabwo yiteguye / Setup required",
        });
        return;
      }
      setErrors({
        form: "Ntitwishoboye kohereza icyemezo cy'ubwishyu. Ongera ugerageze. / We could not submit the payment proof. Please try again.",
      });
    } catch {
      setErrors({
        form: "Ntibishoboka kugera kuri seriveri. Ongera ugerageze. / Could not reach the server. Please try again.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className={cardClass} aria-labelledby="proof-form-heading">
      <h2 id="proof-form-heading" className="text-base font-bold leading-snug text-ink">
        {resubmission ? (
          <Bi rw="Ongera wohereze icyemezo gishya" en="Submit a new payment proof" />
        ) : (
          <Bi rw="Ohereza icyemezo cy'ubwishyu" en="Submit payment proof" />
        )}
      </h2>
      <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-muted">
        <Bi
          rw="Andika nimero y'ubwishyu iri mu butumwa bwa MoMo, hanyuma ushyire ifoto cyangwa PDF y'icyemezo."
          en="Enter the transaction ID from your MoMo SMS and upload the confirmation photo or PDF."
        />
      </p>
      <p className="mt-1 text-xs leading-relaxed text-subtle">
        <Bi
          rw="JPG, PNG cyangwa PDF — ntarenga 2 MB."
          en="JPG, PNG or PDF — maximum 2 MB."
        />
      </p>

      <form noValidate onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label htmlFor="proof-transactionId" className={labelClass}>
            <Bi rw="Nimero y'ubwishyu (Transaction ID)" en="MoMo transaction ID" />
            <span aria-hidden="true" className="ml-1 text-danger">
              *
            </span>
          </label>
          <input
            id="proof-transactionId"
            name="transactionId"
            type="text"
            value={transactionId}
            onChange={(event) => {
              setTransactionId(event.target.value);
              setErrors((previous) => ({ ...previous, transactionId: undefined, form: undefined }));
            }}
            placeholder="e.g. 1234567890"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={64}
            required
            aria-invalid={errors.transactionId ? true : undefined}
            aria-describedby={
              errors.transactionId ? "proof-transactionId-error" : "proof-transactionId-hint"
            }
            className={`${inputClass} mt-1.5 uppercase placeholder:normal-case`}
          />
          <p id="proof-transactionId-hint" className="mt-1.5 text-xs leading-relaxed text-subtle">
            <Bi
              rw="Iri ni nimero iri mu butumwa bwa MoMo bwakwemeje kohereza amafaranga."
              en="This is the transaction ID in the MoMo SMS confirming your payment."
            />
          </p>
          <FieldError id="proof-transactionId-error" message={errors.transactionId} />
        </div>

        <div>
          <label htmlFor="proof-file" className={labelClass}>
            <Bi rw="Icyemezo cy'ubwishyu" en="Payment proof file" />
            <span aria-hidden="true" className="ml-1 text-danger">
              *
            </span>
          </label>
          <input
            ref={fileInputRef}
            id="proof-file"
            name="file"
            type="file"
            accept={PROOF_FILE_INPUT_ACCEPT}
            onChange={handleFileChange}
            required
            aria-invalid={errors.file ? true : undefined}
            aria-describedby={errors.file ? "proof-file-error" : "proof-file-hint"}
            className="mt-1.5 block w-full min-w-0 cursor-pointer rounded-xl border border-line-strong bg-surface text-base text-ink file:mr-3 file:min-h-12 file:cursor-pointer file:border-0 file:border-r file:border-line file:bg-primary-soft file:px-4 file:py-2.5 file:text-sm file:font-semibold file:text-primary hover:file:bg-primary/15 aria-invalid:border-danger"
          />
          <p id="proof-file-hint" className="mt-1.5 text-xs leading-relaxed text-subtle">
            {file ? (
              <span>
                <Bi rw="Fayilo yatoranyijwe" en="Selected file" />:{" "}
                <span className="font-semibold text-ink">{file.name}</span> ({formatBytes(file.size)})
              </span>
            ) : (
              <Bi
                rw="Hitamo ifoto cyangwa PDF (≤ 2 MB)."
                en="Choose a photo or PDF (≤ 2 MB)."
              />
            )}
          </p>
          <FieldError id="proof-file-error" message={errors.file} />
        </div>

        {errors.form ? (
          <div
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger-soft p-3.5 text-sm font-medium leading-relaxed text-danger"
          >
            {errors.form}
          </div>
        ) : null}

        <button type="submit" disabled={submitting} className={primaryButtonClass}>
          {submitting ? (
            <Bi rw="Turakohereza…" en="Submitting…" />
          ) : (
            <Bi rw="Ohereza icyemezo cy'ubwishyu" en="Submit payment proof" />
          )}
        </button>
      </form>
    </section>
  );
}
