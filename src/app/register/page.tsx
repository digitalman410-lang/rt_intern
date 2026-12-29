import type { Metadata } from "next";
import { Suspense } from "react";

import { RegistrationForm } from "@/components/form/RegistrationForm";
import { Bi } from "@/components/i18n/Bi";
import { ContentShell } from "@/components/layout/ContentShell";
import { MAX_FORM_STEP } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Kwiyandikisha / Registration",
};

/** Static shell shown while the client form reads drafts/search params. */
function RegistrationFormFallback() {
  return (
    <div className="flex flex-1 flex-col pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="whitespace-nowrap text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-primary">
          HSW-2027
        </p>
        <p className="whitespace-nowrap text-[0.6875rem] font-semibold text-muted">
          <Bi rw={`Intambwe 1 kuri ${MAX_FORM_STEP}`} en={`Step 1 of ${MAX_FORM_STEP}`} />
        </p>
      </div>
      <div className="mt-2 grid grid-cols-5 gap-1.5" aria-hidden="true">
        {Array.from({ length: MAX_FORM_STEP }, (_, index) => (
          <span
            key={index}
            className={
              index === 0 ? "h-2 rounded-full bg-accent" : "h-2 rounded-full bg-line"
            }
          />
        ))}
      </div>
      <p role="status" className="mt-5 text-sm text-muted">
        <Bi rw="Ifishi irimo gutegurwa…" en="Loading the form…" />
      </p>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <ContentShell>
      <Suspense fallback={<RegistrationFormFallback />}>
        <RegistrationForm />
      </Suspense>
    </ContentShell>
  );
}
