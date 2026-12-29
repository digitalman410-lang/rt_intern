import type { Metadata } from "next";
import { Suspense } from "react";

import { Bi } from "@/components/i18n/Bi";
import { ContentShell } from "@/components/layout/ContentShell";
import { StatusPanel } from "@/components/status/StatusPanel";

export const metadata: Metadata = {
  title: "Reba status / Check status & pay",
};

function StatusFallback() {
  return (
    <div className="flex flex-1 flex-col pt-3">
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
      <p role="status" className="mt-5 text-sm text-muted">
        <Bi rw="Ifishi irimo gutegurwa…" en="Loading status…" />
      </p>
    </div>
  );
}

export default function StatusPage() {
  return (
    <ContentShell>
      <Suspense fallback={<StatusFallback />}>
        <StatusPanel />
      </Suspense>
    </ContentShell>
  );
}
