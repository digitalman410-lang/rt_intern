"use client";

import { useFormContext, useWatch } from "react-hook-form";

import { Bi } from "@/components/i18n/Bi";
import {
  FEE_RWF,
  FIELD_MAX_LENGTH,
  GENDER_OPTIONS,
  YES_NO_OPTIONS,
  formatRwf,
  getDepartment,
  type PaymentChoice,
} from "@/lib/constants";
import { emptyFormValues, type FormValues } from "@/lib/form-defaults";
import { normalizeFormValues, type FormStep } from "@/lib/schemas";
import { formatPhoneForDisplay, normalizePhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

import {
  FieldError,
  FieldLabelText,
  SelectionIndicator,
  describedBy,
  inputClass,
} from "./FormPrimitives";
import { STEP_META } from "./step-meta";

const PAYMENT_CHOICE_OPTIONS: ReadonlyArray<{
  value: PaymentChoice;
  rw: string;
  en: string;
  descRw: string;
  descEn: string;
}> = [
  {
    value: "PAY_NOW",
    rw: "Kwishyura nonaha",
    en: "Pay now",
    descRw:
      "Ujya kuri paji yo kwishyura ako kanya nyuma yo kohereza ifishi, hanyuma wohereze icyemezo cy'ubwishyu.",
    descEn:
      "Go to payment right after submitting your registration, then upload your payment proof.",
  },
];

interface ReviewItem {
  labelRw: string;
  labelEn: string;
  value: string;
  stacked?: boolean;
}

interface ReviewSection {
  step: FormStep;
  items: ReviewItem[];
}

function formatDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : iso;
}

function displayPhone(value: string): string {
  if (!value) return "—";
  const normalized = normalizePhone(value) ?? value.trim();
  return formatPhoneForDisplay(normalized);
}

function genderLabel(value: string): string {
  const option = GENDER_OPTIONS.find((item) => item.value === value);
  return option ? `${option.rw} / ${option.en}` : "—";
}

function yesNoLabel(value: string): string {
  const option = YES_NO_OPTIONS.find((item) => item.value === value);
  return option ? `${option.rw} / ${option.en}` : "—";
}

function displayText(value: string): string {
  return value.trim().length > 0 ? value : "—";
}

function buildSections(values: FormValues): ReviewSection[] {
  const preferred = getDepartment(values.preferredDepartment);
  const second = getDepartment(values.secondDepartment);

  const sections: ReviewSection[] = [
    {
      step: 1,
      items: [
        { labelRw: "Amazina yombi", labelEn: "Full name", value: displayText(values.fullName) },
        {
          labelRw: "Itariki y'amavuko",
          labelEn: "Date of birth",
          value: values.dateOfBirth ? formatDate(values.dateOfBirth) : "—",
        },
        { labelRw: "Igitsina", labelEn: "Gender", value: genderLabel(values.gender) },
        { labelRw: "Telefone", labelEn: "Phone", value: displayPhone(values.phone) },
        {
          labelRw: "Amazina y'umubyeyi",
          labelEn: "Parent/guardian name",
          value: displayText(values.parentGuardianName),
        },
        {
          labelRw: "Nimero y'umubyeyi",
          labelEn: "Parent/guardian phone",
          value: displayPhone(values.parentGuardianPhone),
        },
        {
          labelRw: "WhatsApp",
          labelEn: "WhatsApp",
          value: values.whatsappSameAsPhone
            ? "Nka telefone / Same as phone"
            : displayPhone(values.whatsapp),
        },
        { labelRw: "Imeri", labelEn: "Email", value: displayText(values.email) },
        { labelRw: "Aho utuye", labelEn: "Residence", value: displayText(values.residence) },
      ],
    },
    {
      step: 2,
      items: [
        { labelRw: "Ishuri", labelEn: "School", value: displayText(values.schoolName) },
        { labelRw: "Urwego", labelEn: "Level", value: displayText(values.level) },
        { labelRw: "Option", labelEn: "Trade", value: displayText(values.option) },
        {
          labelRw: "Umwaka w'amashuri",
          labelEn: "Academic year",
          value: displayText(values.academicYear),
        },
        {
          labelRw: "Umurezi",
          labelEn: "Supervisor",
          value: displayText(values.supervisorName),
        },
        {
          labelRw: "Telefone y'umurezi",
          labelEn: "Supervisor phone",
          value: displayPhone(values.supervisorPhone),
        },
      ],
    },
    {
      step: 3,
      items: [
        {
          labelRw: "Ishami rya mbere",
          labelEn: "First choice",
          value: preferred?.name ?? "—",
        },
        {
          labelRw: "Ishami rya kabiri",
          labelEn: "Second choice",
          value: second?.name ?? "Nta rindi / None",
        },
      ],
    },
    {
      step: 4,
      items: [
        {
          labelRw: "Project yakoze",
          labelEn: "Projects done",
          value: yesNoLabel(values.hasProjects),
        },
        ...(values.hasProjects === "YEGO"
          ? [
              {
                labelRw: "Ibisobanuro by'umushinga",
                labelEn: "Project description",
                value: displayText(values.projectsDescription),
                stacked: true,
              },
            ]
          : []),
        {
          labelRw: "Ubumenyi usanzwe ufite",
          labelEn: "Current skills",
          value: displayText(values.currentSkills),
          stacked: true,
        },
        {
          labelRw: "Stage cyangwa akazi",
          labelEn: "Internship",
          value: yesNoLabel(values.hasInternship),
        },
        {
          labelRw: "Ubumenyi ushaka kwiga",
          labelEn: "Skills to learn",
          value: displayText(values.desiredSkills),
          stacked: true,
        },
        {
          labelRw: "Impamvu",
          labelEn: "Motivation",
          value: displayText(values.motivation),
          stacked: true,
        },
        {
          labelRw: "Kwitegura imyitozo",
          labelEn: "Ready for practicals",
          value: yesNoLabel(values.readyForPractical),
        },
      ],
    },
  ];

  return sections;
}

/**
 * Step 5 — Review of steps 1–4, declaration, typed signature (must match the
 * full name), SMS consent and pay-now vs save-and-pay-later choice.
 */
export function StepReview({ onEdit }: { onEdit: (step: FormStep) => void }) {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<FormValues>();

  const watched = useWatch({ control });
  const values = normalizeFormValues({
    ...emptyFormValues,
    ...(watched as Partial<FormValues>),
  });
  const paymentChoice = values.paymentChoice;

  const signatureError = errors.signature;
  const declarationError = errors.declarationAccepted;
  const smsError = errors.smsConsent;
  const paymentError = errors.paymentChoice;

  const sections = buildSections(values);

  return (
    <div className="mt-5 space-y-5">
      <div className="space-y-3">
        {sections.map((section) => {
          const meta = STEP_META[section.step];
          return (
            <section
              key={section.step}
              aria-labelledby={`review-step-${section.step}`}
              className="rounded-xl border border-line bg-surface p-4 shadow-card"
            >
              <div className="flex items-start justify-between gap-x-3">
                <h2
                  id={`review-step-${section.step}`}
                  className="flex min-w-0 items-center gap-2 pt-1 text-sm font-bold leading-snug text-ink"
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[0.6875rem] font-bold text-white"
                  >
                    {section.step}
                  </span>
                  <span className="min-w-0">
                    <span lang="rw">{meta.titleRw}</span>{" "}
                    <span aria-hidden="true" className="font-normal text-subtle">
                      /
                    </span>{" "}
                    <span lang="en">{meta.titleEn}</span>
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => onEdit(section.step)}
                  aria-label={`Hindura ${meta.titleRw} / Edit ${meta.titleEn}`}
                  className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-semibold text-primary transition-colors duration-150 hover:bg-canvas active:bg-line/40"
                >
                  <Bi rw="Hindura" en="Edit" />
                </button>
              </div>

              <dl className="mt-0.5 divide-y divide-line border-t border-line">
                {section.items.map((item) =>
                  item.stacked ? (
                    <div
                      key={item.labelEn}
                      className="py-2.5 first:pt-2.5 last:pb-0"
                    >
                      <dt className="text-xs font-medium leading-relaxed text-subtle">
                        <Bi rw={item.labelRw} en={item.labelEn} />
                      </dt>
                      <dd className="mt-1 whitespace-pre-line break-words text-[0.8125rem] font-medium leading-relaxed text-ink">
                        {item.value}
                      </dd>
                    </div>
                  ) : (
                    <div
                      key={item.labelEn}
                      className="grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-x-3 py-2.5 first:pt-2.5 last:pb-0"
                    >
                      <dt className="text-xs font-medium leading-relaxed text-subtle">
                        <Bi rw={item.labelRw} en={item.labelEn} />
                      </dt>
                      <dd className="min-w-0 break-words text-[0.8125rem] font-medium leading-relaxed text-ink">
                        {item.value}
                      </dd>
                    </div>
                  ),
                )}
              </dl>
            </section>
          );
        })}
      </div>

      <div className="rounded-xl border border-line bg-surface p-4 shadow-card">
        <h2 className="text-sm font-bold text-ink">
          <Bi rw="Indahiro" en="Declaration" />
        </h2>
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">
          <span lang="rw">
            Ndahiriye ko amakuru natanze ari ukuri kandi yuzuye. Nemera ko
            RTGroup ishobora kuyagenzura kandi ikamenyesha ibyerekeye HSW-2027
            kuri telefone cyangwa SMS.
          </span>{" "}
          <span lang="en">
            I declare that the information I have provided is true and complete.
            I agree that RTGroup may verify it and contact me about HSW-2027 by
            phone or SMS.
          </span>
        </p>

        <label
          htmlFor="declarationAccepted"
          className="mt-3 flex min-h-11 cursor-pointer items-start gap-3 border-t border-line pt-3"
        >
          <input
            id="declarationAccepted"
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
            aria-required="true"
            aria-invalid={declarationError ? true : undefined}
            aria-describedby={describedBy(
              declarationError ? "declarationAccepted-error" : undefined,
            )}
            {...register("declarationAccepted")}
          />
          <span className="text-sm font-medium leading-snug text-ink">
            <Bi rw="Nemera iyi ndahiro" en="I accept this declaration" />
          </span>
        </label>
        <FieldError
          id="declarationAccepted-error"
          message={declarationError?.message}
        />

        <div className="mt-3 border-t border-line pt-2">
          <label
            htmlFor="smsConsent"
            className="flex min-h-11 cursor-pointer items-start gap-3 pt-1"
          >
            <input
              id="smsConsent"
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
              aria-required="true"
              aria-invalid={smsError ? true : undefined}
              aria-describedby={describedBy(smsError ? "smsConsent-error" : undefined)}
              {...register("smsConsent")}
            />
            <span className="text-sm font-medium leading-snug text-ink">
              <Bi
                rw="Nemera koherezwa SMS zijyanye n'iyandikishwa ryanjye"
                en="I agree to receive SMS updates about my registration"
              />
            </span>
          </label>
          <FieldError id="smsConsent-error" message={smsError?.message} />
        </div>
      </div>

      <div>
        <label htmlFor="signature" className="block">
          <FieldLabelText
            rw="Umukono w'icyandikisho"
            en="Typed signature"
            required
          />
        </label>
        <p
          id="signature-hint"
          className="mt-1.5 text-[0.8125rem] leading-relaxed text-subtle"
        >
          <Bi
            rw="Andika amazina yawe yose nk'uko wayanditse mu ntambwe ya 1 (inyuguti nkuru cyangwa nto ntacyo bitwara)."
            en="Type your full name as you entered it in step 1 (capital letters do not matter)."
          />
          {values.fullName ? (
            <span className="mt-1 block text-ink">
              <span className="font-semibold">
                <Bi rw="Amazina yanditse" en="Name entered" />:
              </span>{" "}
              <span className="font-semibold">{values.fullName}</span>
            </span>
          ) : null}
        </p>
        <input
          id="signature"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={FIELD_MAX_LENGTH.signature}
          aria-required="true"
          aria-invalid={signatureError ? true : undefined}
          aria-describedby={describedBy(
            "signature-hint",
            signatureError ? "signature-error" : undefined,
          )}
          className={cn(inputClass, "mt-1.5")}
          {...register("signature")}
        />
        <FieldError id="signature-error" message={signatureError?.message} />
      </div>

      <fieldset aria-describedby="paymentChoice-hint">
        <legend className="p-0">
          <FieldLabelText
            rw="Uko ushaka kwishyura"
            en="How do you want to pay?"
            required
          />
        </legend>
        <p
          id="paymentChoice-hint"
          className="mt-1.5 text-[0.8125rem] leading-relaxed text-subtle"
        >
          <Bi
            rw={`Amafaranga y'iyandikishwa ni ${formatRwf(FEE_RWF)}. Wishyura nyuma yo kohereza ifishi ukoresheje Mobile Money.`}
            en={`The registration fee is ${formatRwf(FEE_RWF)}. You will pay via Mobile Money after submitting the form.`}
          />
        </p>

        <div className="mt-3 space-y-2.5">
          {PAYMENT_CHOICE_OPTIONS.map((option) => {
            const selected = paymentChoice === option.value;
            return (
              <label key={option.value} className="relative block cursor-pointer">
                <input
                  type="radio"
                  value={option.value}
                  className="peer sr-only"
                  required
                  aria-describedby={describedBy(
                    "paymentChoice-hint",
                    paymentError ? "paymentChoice-error" : undefined,
                  )}
                  {...register("paymentChoice")}
                  checked={selected}
                />
                <span
                  className={cn(
                    "flex items-start gap-3 rounded-xl border p-3.5 transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary",
                    selected
                      ? "cursor-pointer border-primary bg-primary-soft"
                      : "cursor-pointer border-line-strong bg-surface hover:bg-canvas",
                  )}
                >
                  <SelectionIndicator checked={selected} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-snug text-ink">
                      <Bi rw={option.rw} en={option.en} />
                    </span>
                    <span className="mt-1 block text-[0.8125rem] leading-relaxed text-muted">
                      <Bi rw={option.descRw} en={option.descEn} />
                    </span>
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        <FieldError id="paymentChoice-error" message={paymentError?.message} />
      </fieldset>
    </div>
  );
}
