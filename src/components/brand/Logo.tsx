"use client";

import { useCallback, useState } from "react";

import { EVENT } from "@/lib/constants";
import { cn } from "@/lib/utils";

/**
 * RTGroup logo. The owner adds the real file at `public/logo/logo.png` (or
 * `public/logo/logo.webp`), never redrawn or recolored. `logoSrc` is resolved
 * on the server at build/request time via `getBrandLogo()`; if no file is
 * present (or it fails to load), a plain typographic fallback is shown so the
 * app stays usable during setup and development.
 */

const SIZE = {
  sm: {
    logo: "h-8",
    fallbackName: "text-base",
    fallbackTag: "text-[0.5rem]",
    bar: "h-5",
  },
  md: {
    logo: "h-11",
    fallbackName: "text-xl",
    fallbackTag: "text-[0.5625rem]",
    bar: "h-7",
  },
  lg: {
    logo: "h-16",
    fallbackName: "text-2xl",
    fallbackTag: "text-[0.625rem]",
    bar: "h-10",
  },
} as const;

export type LogoSize = keyof typeof SIZE;

interface LogoProps {
  size?: LogoSize;
  className?: string;
  /** Public URL of the owner logo (from `getBrandLogo()` on the server), or null. */
  logoSrc?: string | null;
}

export function Logo({ size = "md", className, logoSrc = null }: LogoProps) {
  const [failed, setFailed] = useState(false);
  const styles = SIZE[size];

  // The error may resolve before hydration, in which case `onError` never
  // fires in React. Inspect the element as soon as the ref attaches.
  const detectMissing = useCallback((img: HTMLImageElement | null) => {
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, []);

  if (!logoSrc || failed) {
    return (
      <span className={cn("inline-flex items-center gap-2.5", className)}>
        <span
          aria-hidden="true"
          className={cn("w-1 shrink-0 rounded-full bg-accent", styles.bar)}
        />
        <span className="flex flex-col leading-none">
          <span className={cn("font-bold tracking-tight text-brand-navy", styles.fallbackName)}>
            {EVENT.organizerShort}
          </span>
          <span
            className={cn(
              "mt-1.5 font-semibold uppercase tracking-[0.16em] text-muted",
              styles.fallbackTag,
            )}
          >
            {EVENT.tagline}
          </span>
        </span>
      </span>
    );
  }

  return (
    // Local owner-provided asset with unknown intrinsic dimensions: a plain
    // <img> keeps its natural aspect ratio (height is constrained, width auto).
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={detectMissing}
      src={logoSrc}
      alt={`${EVENT.organizer} (${EVENT.organizerShort}) — ${EVENT.tagline}`}
      className={cn("w-auto max-w-full object-contain object-left", styles.logo, className)}
      onError={() => setFailed(true)}
      draggable={false}
    />
  );
}
