"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { Bi } from "@/components/i18n/Bi";
import { SiteToastStack } from "@/components/notifications/SiteToast";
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
import {
  STATUS_LABELS,
  formatRwf,
  getDepartment,
  type SubmittedStatus,
} from "@/lib/constants";
import { formatPhoneForDisplay } from "@/lib/phone";
import type { RegistrationSnapshot } from "@/lib/api-types";
import { cn } from "@/lib/utils";

function headingForStatus(status: SubmittedStatus): { rw: string; en: string } {
  switch (status) {
    case "PAYMENT_SUBMITTED":
      return { rw: "Icyemezo cy'ubwishyu cyatanzwe", en: "Payment proof submitted" };
    case "APPROVED":
      return { rw: "Yemejwe", en: "Approved" };
    case "REJECTED":
      return { rw: "Yanzwe", en: "Rejected" };
    case "AWAITING_PAYMENT":
    default:
      return { rw: "Itegereje kwishyura", en: "Awaiting payment" };
  }
}

function paymentStatusText(registration: RegistrationSnapshot): string {
  if (registration.paymentVerified) return "Yemejwe / Verified";
  if (registration.status === "PAYMENT_SUBMITTED") {
    return "Byatanzwe - birategereje igenzura / Submitted - awaiting verification";
  }
  if (registration.payment.rejectionReason) return "Icyemezo cyanenzwe / Proof rejected";
  if (registration.status === "REJECTED") return "Ntibyemejwe / Not verified";
  return "Ntibyatanzwe / Not submitted";
}

function DetailRow({
  labelRw,
  labelEn,
  value,
  stacked = false,
}: {
  labelRw: string;
  labelEn: string;
  value: string;
  stacked?: boolean;
}) {
  if (stacked) {
    return (
      <div className="border-b border-line py-2.5 last:border-b-0 last:pb-0 first:pt-0">
        <dt className="text-xs font-medium leading-relaxed text-subtle">
          <Bi rw={labelRw} en={labelEn} />
        </dt>
        <dd className="mt-1 break-words whitespace-pre-line text-[0.8125rem] font-semibold leading-relaxed text-ink">
          {value}
        </dd>
      </div>
    );
  }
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

function SectionCard({
  headingRw,
  headingEn,
  children,
}: {
  headingRw: string;
  headingEn: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-line bg-surface p-4 shadow-card">
      <h2 className="text-sm font-bold leading-snug text-ink">
        <Bi rw={headingRw} en={headingEn} />
      </h2>
      <div className="mt-3 border-t border-line pt-3">{children}</div>
    </section>
  );
}

function StatusCallout({ registration }: { registration: RegistrationSnapshot }) {
  const regParam = encodeURIComponent(registration.regNumber);
  const heading = headingForStatus(registration.status);

  if (registration.status === "AWAITING_PAYMENT") {
    if (registration.payment.rejectionReason) {
      return (
        <section
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger-soft p-4"
        >
          <h2 className="text-base font-bold leading-snug text-danger">
            <Bi rw="Icyemezo cy'ubwishyu cyanze" en="Payment proof rejected" />
          </h2>
          <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink">
            <span className="font-semibold">
              <Bi rw="Impamvu" en="Reason" />:
            </span>{" "}
            {registration.payment.rejectionReason}
          </p>
          <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">
            <Bi
              rw="Ongera wohereze icyemezo gishya cy'ubwishyu kugira ngo iyandikishwa yawe ikomeze."
              en="Submit a new payment proof so your registration can continue."
            />
          </p>
          <Link href={`/payment?reg=${regParam}`} className={cn(primaryButtonClass, "mt-3")}>
            <Bi rw="Ongera wohereze icyemezo" en="Submit a new proof" />
          </Link>
        </section>
      );
    }

    return (
      <section className="rounded-xl border border-warning/30 bg-warning-soft p-4">
        <h2 className="text-base font-bold leading-snug text-warning">
          <Bi rw={heading.rw} en={heading.en} />
        </h2>
        <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink">
          <Bi
            rw={`Ohereza ${formatRwf(registration.feeRwf)} ukoresheje Mobile Money hanyuma wohereze icyemezo cy'ubwishyu.`}
            en={`Send ${formatRwf(registration.feeRwf)} via Mobile Money and submit your payment proof.`}
          />
        </p>
        <Link href={`/payment?reg=${regParam}`} className={cn(primaryButtonClass, "mt-3")}>
          <Bi rw="Kwishyura nonaha" en="Pay now" />
        </Link>
      </section>
    );
  }

  if (registration.status === "PAYMENT_SUBMITTED") {
    return (
      <section className="rounded-xl border border-primary/25 bg-primary-soft p-4">
        <h2 className="text-base font-bold leading-snug text-primary">
          <Bi rw={heading.rw} en={heading.en} />
        </h2>
        <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink">
          <Bi
            rw="Turagenzura ubwishyu bwawe. Uzamenyeshwa nyuma y'igenzura."
            en="We are verifying your payment. You will be notified once it has been checked."
          />
        </p>
      </section>
    );
  }

  if (registration.status === "APPROVED") {
    return (
      <section className="rounded-xl border border-success/30 bg-success-soft p-4">
        <h2 className="text-base font-bold leading-snug text-success">
          <Bi rw={heading.rw} en={heading.en} />
        </h2>
        <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink">
          <Bi
            rw="Kwiyandikisha kwawe kwemejwe. Kuramo ifishi yawe hano hepfo."
            en="Your registration has been approved. Download your registration slip below."
          />
        </p>
      </section>
    );
  }

  return (
    <section role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-4">
      <h2 className="text-base font-bold leading-snug text-danger">
        <Bi rw={heading.rw} en={heading.en} />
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
            rw="Iyi yandikishwa yanzwe. Vugana na RTGroup ubashe kubona amakuru."
            en="This registration was rejected. Contact RTGroup for details."
          />
        )}
      </p>
    </section>
  );
}

/**
 * Status & payment lookup page (`/status`). Shows the registration state,
 * payment details, timeline, pay/resubmit actions and the PDF slip download.
 * Without a valid `hsw_reg` cookie it asks for registration number + phone.
 */
export function StatusPanel() {
  const searchParams = useSearchParams();
  const initialReg = (searchParams.get("reg") ?? "").trim();
  const { state, registration, problem, refresh, accept } =
    useRegistrationAccess(initialReg);
  const { toasts, dismissToast } = useRegistrationNotifications({
    registration,
    state,
    refresh,
  });
  const [refreshing, setRefreshing] = useState(false);

  async function handleRefresh() {
    if (refreshing) return;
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
          <span lang="rw">Reba status</span>{" "}
          <span aria-hidden="true" className="font-normal text-subtle">
            /
          </span>{" "}
          <span lang="en" className="text-primary">
            Check status &amp; pay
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
              rw="Reba aho iyandikishwa yawe igeze, wishyure cyangwa ukure ifishi ya PDF."
              en="See where your registration stands, pay or download your PDF slip."
            />
          </p>
        )}
      </div>

      {state === "idle" ? (
        <div className="mt-5">
          <RegistrationLookupForm initialRegNumber={initialReg} onFound={accept} />
        </div>
      ) : null}

      {state === "loading" ? (
        <p role="status" className="mt-6 text-sm leading-relaxed text-muted">
          <Bi rw="Turashakisha iyandikishwa…" en="Loading your registration…" />
        </p>
      ) : null}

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
                rw="Injiza nimero y'iyandikishwa na telefone wakoresheje mu ifishi kugira ngo urebe status."
                en="Enter your registration number and the phone you used on the form to view your status."
              />
            )}
          </p>
          <RegistrationLookupForm initialRegNumber={initialReg} onFound={accept} />
        </div>
      ) : null}

      {state === "error" ? (
        <div className="mt-5 space-y-4">
          <div
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm leading-relaxed text-danger"
          >
            <p className="font-semibold">
              {problem === "network" ? (
                <Bi rw="Ntibishoboka kugera kuri seriveri" en="Could not reach the server" />
              ) : problem && problem !== "server" ? (
                <Bi rw="Sisitemu ntabwo yiteguye" en="System setup required" />
              ) : (
                <Bi rw="Hari ikibazo cyabaye" en="Something went wrong" />
              )}
            </p>
            <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink">
              {problem && problem !== "network" && problem !== "server" ? (
                problem
              ) : (
                <Bi
                  rw="Ongera ugerageze. Niba ikibazo gikomeza, saba umuyobozi."
                  en="Please try again. If the problem continues, contact the administrator."
                />
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void handleRefresh();
            }}
            className={secondaryButtonClass}
          >
            <Bi rw="Ongera ugerageze" en="Try again" />
          </button>
        </div>
      ) : null}

      {state === "ready" && registration ? (
        <div className="mt-4 space-y-4">
          <StatusCallout registration={registration} />

          <SectionCard headingRw="Umunyeshuri" headingEn="Student">
            <dl>
              <DetailRow labelRw="Amazina yombi" labelEn="Full name" value={registration.form.fullName} />
              <DetailRow
                labelRw="Telefone"
                labelEn="Phone"
                value={formatPhoneForDisplay(registration.form.phone)}
              />
              <DetailRow
                labelRw="Amazina y'umubyeyi"
                labelEn="Parent/guardian"
                value={registration.form.parentGuardianName || "—"}
              />
              <DetailRow
                labelRw="Nimero y'umubyeyi"
                labelEn="Parent/guardian phone"
                value={formatPhoneForDisplay(registration.form.parentGuardianPhone) || "—"}
              />
              <DetailRow labelRw="Imeri" labelEn="Email" value={registration.form.email} />
              <DetailRow
                labelRw="Ishuri"
                labelEn="School"
                value={`${registration.form.schoolName} · ${registration.form.level} · ${registration.form.option}`}
              />
              <DetailRow
                labelRw="Ishami rya mbere"
                labelEn="First choice"
                value={
                  getDepartment(registration.form.preferredDepartment)?.name ??
                  registration.form.preferredDepartment
                }
              />
              {registration.form.secondDepartment ? (
                <DetailRow
                  labelRw="Ishami rya kabiri"
                  labelEn="Second choice"
                  value={
                    getDepartment(registration.form.secondDepartment)?.name ??
                    registration.form.secondDepartment
                  }
                />
              ) : null}
              {registration.departmentAssigned ? (
                <DetailRow
                  labelRw="Ishami ryahawe"
                  labelEn="Department assigned"
                  value={
                    getDepartment(registration.departmentAssigned)?.name ??
                    registration.departmentAssigned
                  }
                />
              ) : null}
              <DetailRow
                labelRw="Amafaranga y'iyandikishwa"
                labelEn="Registration fee"
                value={formatRwf(registration.feeRwf)}
              />
              <DetailRow
                labelRw="Byatanzwe"
                labelEn="Submitted"
                value={formatDateTime(registration.submittedAt)}
              />
            </dl>
          </SectionCard>

          <SectionCard headingRw="Kwishyura" headingEn="Payment">
            <dl>
              <DetailRow
                labelRw="Uburyo"
                labelEn="Method"
                value="Mobile Money (MoMo)"
              />
              <DetailRow
                labelRw="Imiterere y'ubwishyu"
                labelEn="Payment status"
                value={paymentStatusText(registration)}
              />
              {registration.payment.transactionId ? (
                <DetailRow
                  labelRw="Nimero y'ubwishyu"
                  labelEn="Transaction ID"
                  value={registration.payment.transactionId}
                />
              ) : null}
              {registration.payment.submittedAt ? (
                <DetailRow
                  labelRw="Icyemezo cyatanzwe"
                  labelEn="Proof submitted"
                  value={formatDateTime(registration.payment.submittedAt)}
                />
              ) : null}
              {registration.payment.proof ? (
                <DetailRow
                  labelRw="Fayilo y'icyemezo"
                  labelEn="Proof file"
                  value={`${registration.payment.proof.filename} · ${Math.max(
                    1,
                    Math.round(registration.payment.proof.size / 1024),
                  )} KB`}
                  stacked
                />
              ) : null}
              {registration.payment.rejectionReason ? (
                <DetailRow
                  labelRw="Impamvu yo kwanga icyemezo"
                  labelEn="Proof rejection reason"
                  value={registration.payment.rejectionReason}
                  stacked
                />
              ) : null}
            </dl>
          </SectionCard>

          {registration.statusHistory.length > 0 ? (
            <SectionCard headingRw="Amateka ya status" headingEn="Status history">
              <ol className="space-y-3 border-l-2 border-line pl-4">
                {registration.statusHistory.map((entry, index) => (
                  <li key={`${entry.status}-${entry.at}-${index}`} className="relative">
                    <span
                      aria-hidden="true"
                      className="absolute -left-[1.3125rem] top-1.5 h-2 w-2 rounded-full bg-primary"
                    />
                    <p className="text-[0.8125rem] font-semibold leading-snug text-ink">
                      <span lang="rw">{STATUS_LABELS[entry.status].rw}</span>{" "}
                      <span aria-hidden="true" className="font-normal text-subtle">
                        /
                      </span>{" "}
                      <span lang="en">{STATUS_LABELS[entry.status].en}</span>
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-subtle">
                      {formatDateTime(entry.at)}
                      {entry.byName ? ` · ${entry.byName}` : ""}
                    </p>
                    {entry.reason && entry.reason !== "Registration submitted" ? (
                      <p className="mt-1 break-words text-xs leading-relaxed text-muted">
                        {entry.reason}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            </SectionCard>
          ) : null}

          <div className="space-y-2 border-t border-line pt-4">
            <a
              href={`/api/registrations/${encodeURIComponent(registration.regNumber)}/slip`}
              className={cn(secondaryButtonClass)}
            >
              <Bi rw="Kuramo ifishi (PDF)" en="Download registration slip (PDF)" />
            </a>
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              <button
                type="button"
                onClick={() => {
                  void handleRefresh();
                }}
                disabled={refreshing}
                className={textLinkClass}
              >
                {refreshing ? (
                  <Bi rw="Turavugurura…" en="Refreshing…" />
                ) : (
                  <Bi rw="Ongera ugenzure status" en="Refresh status" />
                )}
              </button>
              <Link href="/" className={textLinkClass}>
                ← <span className="ml-1.5"><Bi rw="Subira ahabanza" en="Back to start" /></span>
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      <SiteToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
