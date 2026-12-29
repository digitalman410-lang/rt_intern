import Link from "next/link";

import { Logo } from "@/components/brand/Logo";
import { getBrandLogo } from "@/lib/brand";

export default function NotFound() {
  const logoSrc = getBrandLogo()?.src ?? null;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-5 py-10">
      <div className="w-full max-w-sm text-center">
        <Logo size="md" logoSrc={logoSrc} className="mx-auto object-center" />
        <p className="mt-7 text-xs font-semibold uppercase tracking-[0.16em] text-subtle">
          404
        </p>
        <h1 className="mt-2 text-xl font-bold leading-snug text-ink">
          Ifishi ntabwo ibonetse
        </h1>
        <p className="mt-1 text-base font-medium text-muted">Page not found</p>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Iyi paji ntabwo ibaho cyangwa yimuwe. Subira ahabanza ukomeze
          kwiyandikisha. / This page does not exist or has moved. Go back to the
          start to continue.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-white shadow-card transition-colors duration-150 ease-out hover:bg-primary-hover active:bg-primary-active"
        >
          Subira ahabanza / Back to start
        </Link>
      </div>
    </main>
  );
}
