"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { Bi } from "@/components/i18n/Bi";
import { SiteToastStack } from "@/components/notifications/SiteToast";
import { PaymentInstructions } from "@/components/registration/PaymentInstructions";
import { ProofUploadForm } from "@/components/registration/ProofUploadForm";
import { RegistrationLookupForm } from "@/components/registration/RegistrationLookupForm";
import { StatusBadge } from "@/components/registration/StatusBadge";
import {
  formatDateTime,
  primaryButtonClass,
  secondaryButtonClass,
  textLinkClass,
} from "@/components/registration/ui";
import { useRegistrationAccess } from "@/components/registration/use-registration";
import { useRegistrationNotifications } from "@/components/registration/use-registration-notifications";
import { formatRwf } from "@/lib/constants";
import { cn } from "@/lib/utils";

function LoadingState() {
  return (
    <p role="status" className="mt-6 text-sm leading-relaxed text-muted">
      <Bi rw="Turashakisha iyandikishwa…" en="Loading your registration…" />
    </p>
  );
}

function ProblemState({
  problem,
  onRetry,
}: {
  problem: string | null;
  onRetry: () => void;
}) {
  const isSetup = problem && problem !== "network" && problem !== "server";
  return (
    <div className="mt-5 space-y-4">
      <div
        role="alert"
        className="rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm leading-relaxed text-danger"
      >
        <p className="font-semibold">
          {problem === "network" ? (
            <Bi
              rw="Ntibishoboka kugera kuri seriveri"
              en="Could not reach the server"
            />
          ) : isSetup ? (
            <Bi rw="Sisitemu ntabwo yiteguye" en="System setup required" />
          ) : (
            <Bi rw="Hari ikibazo cyabaye" en="Something went wrong" />
          )}
        </p>
        {isSetup ? (
          <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink">{problem}</p>
        ) : (
          <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink">
            <Bi
              rw="Ongera ugerageze. Niba ikibazo gikomeza, saba umuyobozi."
              en="Please try again. If the problem continues, contact the administrator."
            />
          </p>
        )}
      </div>
      <button type="button" onClick={onRetry} className={secondaryButtonClass}>
        <Bi rw="Ongera ugerageze" en="Try again" />
      </button>
    </div>
  );
}

function SummaryRow({ labelRw, labelEn, value }: { labelRw: string; labelEn: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-line py-2.5 last:border-b-0 last:pb-0 first:pt-0">
      <dt className="text-xs font-medium leading-relaxed text-subtle">
        <Bi rw={labelRw} en={labelEn} />
      </dt>
      <dd className="min-w-0 break-words text-right text-[0.8125rem] font-semibold leading-relaxed text-ink">
        {value}
      </dd>
    </div>
  );
}

/**
 * Manual MoMo payment screen. Reached right after choosing "Pay now" or from
 * the status page when a payment is still awaited (including after a rejected
 * proof). Uses the signed `hsw_reg` cookie; without a valid cookie it asks for
 * registration number + phone via the shared lookup form.
 */
export function PaymentPanel() {
  const searchParams = useSearchParams();
  const initialReg = (searchParams.get("reg") ?? "").trim();
  const { state, registration, problem, refresh, accept, markUnauthorized } =
    useRegistrationAccess(initialReg);
  const { toasts, dismissToast } = useRegistrationNotifications({
    registration,
    state,
    refresh,
  });
  const [refreshing, setRefreshing] = useState(false);

  async function handleRetry() {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col pt-3">
      <div>
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-primary">
          HSW-2027
        </p>
        <h1 className="mt-1 text-[1.625rem] font-bold leading-[1.15] tracking-tight text-ink">
          <span lang="rw">Kwishyura</span>{" "}
          <span aria-hidden="true" className="font-normal text-subtle">
            /
          </span>{" "}
          <span lang="en" className="text-primary">
            Payment
          </span>
        </h1>
        {registration ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold tracking-wide text-ink">
              {registration.regNumber}
            </span>
            <StatusBadge status={registration.status} />
          </div>
        ) : (
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            <Bi
              rw="Ohereza icyemezo cy'ubwishyu bwa Mobile Money kuri iyi yandikishwa."
              en="Submit your Mobile Money payment proof for this registration."
            />
          </p>
        )}
      </div>

      {state === "idle" ? (
        <div className="mt-5">
          <RegistrationLookupForm initialRegNumber={initialReg} onFound={accept} />
        </div>
      ) : null}

      {state === "loading" ? <LoadingState /> : null}

      {state === "unauthorized" ? (
        <div className="mt-5 space-y-4">
          <p className="text-sm leading-relaxed text-muted">
            {problem === "not_found" ? (
              <Bi
                rw="Nta yandikishwa ibonetse kuri iyi nimero. Injiza nimero yawe na telefone wakoresheje."
                en="We could not find that registration on this device. Enter your registration number and the phone you used."
              />
            ) : (
              <Bi
                rw="Iyandikishwa ntishobora kufungurwa kuri iyi mudasobwa. Injiza nimero y'iyandikishwa na telefone wakoresheje mu ifishi."
                en="This registration cannot be opened on this device yet. Enter your registration number and the phone you used on the form."
              />
            )}
          </p>
          <RegistrationLookupForm initialRegNumber={initialReg} onFound={accept} />
        </div>
      ) : null}

      {state === "error" ? (
        <ProblemState
          problem={problem}
          onRetry={() => {
            void handleRetry();
          }}
        />
      ) : null}

      {state === "ready" && registration ? (
        <div className="mt-4 space-y-4">
          {registration.status === "AWAITING_PAYMENT" ? (
            <>
              {registration.payment.rejectionReason ? (
                <div
                  role="alert"
                  className="rounded-xl border border-danger/30 bg-danger-soft p-4"
                >
                  <p className="text-sm font-bold text-danger">
                    <Bi rw="Icyemezo cy'ubwishyu cyanze" en="Payment proof rejected" />
                  </p>
                  <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink">
                    <span className="font-semibold">
                      <Bi rw="Impamvu" en="Reason" />:
                    </span>{" "}
                    {registration.payment.rejectionReason}
                  </p>
                  <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">
                    <Bi
                      rw="Ongera wohereze icyemezo gishya hepfo."
                      en="Submit a new payment proof below."
                    />
                  </p>
                </div>
              ) : null}

              <PaymentInstructions
                regNumber={registration.regNumber}
                feeRwf={registration.feeRwf}
              />
              <ProofUploadForm
                registration={registration}
                onSubmitted={accept}
                onUnauthorized={markUnauthorized}
              />
            </>
          ) : null}

          {registration.status === "PAYMENT_SUBMITTED" ? (
            <section className="rounded-xl border border-primary/25 bg-primary-soft p-4">
              <h2 className="text-base font-bold leading-snug text-primary">
                <Bi
                  rw="Icyemezo cy'ubwishyu cyatanzwe"
                  en="Payment proof submitted"
                />
              </h2>
              <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink">
                <Bi
                  rw="Turagenzura ubwishyu bwawe. Uzamenyeshwa nyuma y'igenzura."
                  en="We are verifying your payment. You will be notified once it has been checked."
                />
              </p>
              <dl className="mt-3 border-t border-primary/20 pt-3">
                {registration.payment.transactionId ? (
                  <SummaryRow
                    labelRw="Nimero y'ubwishyu"
                    labelEn="Transaction ID"
                    value={registration.payment.transactionId}
                  />
                ) : null}
                {registration.payment.submittedAt ? (
                  <SummaryRow
                    labelRw="Byatanzwe"
                    labelEn="Submitted"
                    value={formatDateTime(registration.payment.submittedAt)}
                  />
                ) : null}
              </dl>
            </section>
          ) : null}

          {registration.status === "APPROVED" ? (
            <section className="rounded-xl border border-success/30 bg-success-soft p-4">
              <h2 className="text-base font-bold leading-snug text-success">
                <Bi rw="Yemejwe" en="Approved" />
              </h2>
              <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink">
                <Bi
                  rw="Kwiyandikisha kwawe n'ubwishyu byemejwe."
                  en="Your registration and payment have been approved."
                />
              </p>
            </section>
          ) : null}

          {registration.status === "REJECTED" ? (
            <section className="rounded-xl border border-danger/30 bg-danger-soft p-4">
              <h2 className="text-base font-bold leading-snug text-danger">
                <Bi rw="Yanzwe" en="Rejected" />
              </h2>
              <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink">
                {registration.rejectionReason ? (
                  <>
                    <span className="font-semibold">
                      <Bi rw="Impamvu" en="Reason" />:
                    </span>{" "}
                    {registration.rejectionReason}
                  </>
                ) : (
                  <Bi
                    rw="Iyi yandikishwa yanzwe. Vugana na RTGroup."
                    en="This registration was rejected. Contact RTGroup."
                  />
                )}
              </p>
            </section>
          ) : null}

          <div className="space-y-2 border-t border-line pt-4">
            <Link
              href={`/status?reg=${encodeURIComponent(registration.regNumber)}`}
              className={cn(primaryButtonClass)}
            >
              <Bi rw="Reba status yuzuye" en="View full status" />
            </Link>
            <a
              href={`/api/registrations/${encodeURIComponent(registration.regNumber)}/slip`}
              className={cn(secondaryButtonClass)}
            >
              <Bi rw="Kuramo ifishi (PDF)" en="Download registration slip (PDF)" />
            </a>
            <div className="flex flex-wrap items-center justify-between gap-x-4 pt-1">
              <Link href="/" className={textLinkClass}>
                ← <span className="ml-1.5"><Bi rw="Subira ahabanza" en="Back to start" /></span>
              </Link>
              <p className="text-xs text-subtle">
                <Bi rw="Amafaranga" en="Fee" />: {formatRwf(registration.feeRwf)}
              </p>
            </div>
          </div>

        </div>
      ) : null}

      {refreshing ? (
        <p role="status" className="sr-only">
          <Bi rw="Turavugurura…" en="Refreshing…" />
        </p>
      ) : null}

      <SiteToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
