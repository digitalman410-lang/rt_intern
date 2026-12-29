import type { Metadata } from "next";
import { Suspense } from "react";

import { Bi } from "@/components/i18n/Bi";
import { ContentShell } from "@/components/layout/ContentShell";
import { PaymentPanel } from "@/components/payment/PaymentPanel";

export const metadata: Metadata = {
  title: "Kwishyura / Payment",
};

function PaymentFallback() {
  return (
    <div className="flex flex-1 flex-col pt-3">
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
      <p role="status" className="mt-5 text-sm text-muted">
        <Bi rw="Ifishi irimo gutegurwa…" en="Loading payment…" />
      </p>
    </div>
  );
}

export default function PaymentPage() {
  return (
    <ContentShell>
      <Suspense fallback={<PaymentFallback />}>
        <PaymentPanel />
      </Suspense>
    </ContentShell>
  );
}
