import Link from "next/link";

import { Logo } from "@/components/brand/Logo";
import { getBrandLogo } from "@/lib/brand";
import { EVENT } from "@/lib/constants";
import { cn } from "@/lib/utils";

/**
 * Minimal shell for form, payment and status screens: only a small logo
 * (links back to the start screen) and the page content. No navbar or footer.
 */
export function ContentShell({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const logoSrc = getBrandLogo()?.src ?? null;

  return (
    <main className={cn("min-h-dvh bg-canvas", className)}>
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-8 pt-5 sm:px-6">
        <header className="flex shrink-0 items-center">
          <Link
            href="/"
            aria-label={`${EVENT.organizerShort} ${EVENT.code} — Subira ahabanza / Back to start`}
            className="inline-flex min-h-11 items-center rounded-lg"
          >
            <Logo size="sm" logoSrc={logoSrc} />
          </Link>
        </header>
        <div className="flex flex-1 flex-col">{children}</div>
      </div>
    </main>
  );
}
