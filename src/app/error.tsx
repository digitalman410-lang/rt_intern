"use client";

import Link from "next/link";
import { useEffect } from "react";

/**
 * Route-level error boundary. Shows a plain bilingual fallback without any
 * technical detail; the actual error is only logged to the browser console.
 */
export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-5 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 text-center shadow-card">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-danger">
          HSW-2027
        </p>
        <h1 className="mt-2 text-xl font-bold leading-snug text-ink">
          Habaye ikibazo
        </h1>
        <p className="mt-1 text-base font-medium text-muted">
          Something went wrong
        </p>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Ntitwashoboye kwerekana iyi paji. Ongera ugerageze cyangwa usubire
          ahabanza. / We could not display this page. Try again or go back to
          the start.
        </p>
        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-white shadow-card transition-colors duration-150 ease-out hover:bg-primary-hover active:bg-primary-active"
          >
            Ongera ugerageze / Try again
          </button>
          <Link
            href="/"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors duration-150 ease-out hover:bg-primary-soft"
          >
            Subira ahabanza / Back to start
          </Link>
        </div>
      </div>
    </main>
  );
}
