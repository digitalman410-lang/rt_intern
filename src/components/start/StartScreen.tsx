"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

// Static import so the image URL is content-hashed: replacing the file with a
// real photo busts the image cache automatically after a rebuild.
import workshopHero from "../../../public/photos/workshop-hero.png";
import { Logo } from "@/components/brand/Logo";
import { Bi } from "@/components/i18n/Bi";
import { useResumableLocalDraft } from "@/hooks/use-local-draft";
import { EVENT, formatRwf } from "@/lib/constants";
import { clearLocalDraft } from "@/lib/draft-storage";
import { cn } from "@/lib/utils";

import { ResumePanel } from "./ResumePanel";

function ArrowRightIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 shrink-0 transition-transform duration-150 ease-out group-active:translate-x-0.5"
    >
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

/**
 * Compact start screen (fits a 360×640 phone without scrolling).
 * - No saved draft: primary CTA opens step 1 of the form.
 * - Saved local draft: CTA continues at the saved step, with "Start again"
 *   below. "Start again" opens a compact inline confirmation that clears the
 *   device draft and the server draft linked to this device.
 * - "Resume a saved draft" switches to an inline phone + SMS code panel that
 *   retrieves a draft saved on another device.
 */
export function StartScreen({ logoSrc }: { logoSrc: string | null }) {
  const router = useRouter();
  const draft = useResumableLocalDraft();
  const [confirmingRestart, setConfirmingRestart] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [resuming, setResuming] = useState(false);
  const startAgainRef = useRef<HTMLButtonElement>(null);
  const confirmEraseRef = useRef<HTMLButtonElement>(null);
  const resumeTriggerRef = useRef<HTMLButtonElement>(null);

  const hasDraft = draft !== null;
  const ctaHref = draft ? `/register?step=${draft.currentStep}` : "/register";
  const showConfirm = confirmingRestart || restarting;

  function openResume() {
    setConfirmingRestart(false);
    setResuming(true);
  }

  function closeResume() {
    setResuming(false);
    window.requestAnimationFrame(() => resumeTriggerRef.current?.focus());
  }

  function openConfirm() {
    setConfirmingRestart(true);
    // Move focus to the confirmation action on the next frame.
    window.requestAnimationFrame(() => confirmEraseRef.current?.focus());
  }

  function closeConfirm() {
    setConfirmingRestart(false);
    window.requestAnimationFrame(() => startAgainRef.current?.focus());
  }

  function handleStartAgain() {
    if (restarting) return;
    setRestarting(true);
    // Clear this device immediately so closing the tab now still forgets the draft.
    clearLocalDraft();

    // Delete the server draft linked to this device in the background.
    // `keepalive` lets the request finish even after navigation; failure never
    // blocks starting over (the local data is already gone).
    try {
      void fetch("/api/draft", {
        method: "DELETE",
        credentials: "same-origin",
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Network unavailable — carry on.
    }

    router.push("/register?new=1");
  }

  return (
    <main className="flex min-h-dvh flex-col bg-canvas">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-1 flex-col px-5 pb-4 pt-5 sm:px-6">
        <header className="flex shrink-0 items-center justify-between gap-3">
          <Logo size="md" logoSrc={logoSrc} />
          {!resuming ? (
            <button
              ref={resumeTriggerRef}
              type="button"
              onClick={openResume}
              className="inline-flex min-h-11 shrink-0 flex-col items-end justify-center rounded-lg px-1 text-right text-xs font-semibold leading-tight text-muted underline decoration-line-strong underline-offset-2 transition-colors duration-150 hover:text-primary hover:decoration-primary"
            >
              <span lang="rw">Kubura ifishi</span>
              <span lang="en">Resume draft</span>
            </button>
          ) : null}
        </header>

        {resuming ? (
          <ResumePanel onExit={closeResume} />
        ) : (
          <>
        <section className="flex flex-1 flex-col justify-center py-4">
          <div className="relative aspect-[3/1] w-full overflow-hidden rounded-2xl bg-primary-soft shadow-card [@media(max-height:600px)]:hidden">
            <Image
              src={workshopHero}
              alt="HSW-2027 workshop — abanyeshuri bakora imyitozo y'ikoranabuhanga / students doing hands-on practicals at RTGroup"
              fill
              priority
              placeholder="blur"
              sizes="(max-width: 448px) 100vw, 448px"
              className="object-cover"
            />
          </div>

          <h1 className="mt-4 text-[1.75rem] font-bold leading-[1.08] tracking-tight text-ink">
            {EVENT.code}{" "}
            <span className="block text-primary">Hands-on Skills Workshop</span>
          </h1>

          <p className="mt-2.5 text-[0.9375rem] leading-snug text-muted" lang="en">
            {EVENT.eventLine}
          </p>

          <dl className="mt-4 grid grid-cols-[1.15fr_0.85fr] gap-px overflow-hidden rounded-xl border border-line bg-line">
            <div className="bg-surface px-3.5 py-2.5">
              <dt className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-subtle">
                <Bi rw="Aho bibera" en="Location" />
              </dt>
              <dd className="mt-1 text-[0.8125rem] font-semibold leading-snug text-ink">
                {EVENT.location}
              </dd>
            </div>
            <div className="bg-surface px-3.5 py-2.5">
              <dt className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-subtle">
                <Bi rw="Amafaranga" en="Fee" />
              </dt>
              <dd className="mt-1 text-[0.8125rem] font-semibold leading-snug text-ink">
                {formatRwf(EVENT.feeRwf)}
              </dd>
            </div>
          </dl>
        </section>

        <section aria-label="Kwiyandikisha / Registration" className="shrink-0">
          <Link
            href={ctaHref}
            aria-disabled={restarting || undefined}
            onClick={(event) => {
              if (restarting) event.preventDefault();
            }}
            className={cn(
              "group flex min-h-[3.25rem] w-full items-center justify-between gap-3 rounded-xl bg-primary px-4 py-2.5 text-white shadow-card transition-[background-color,transform,opacity] duration-150 ease-out hover:bg-primary-hover active:scale-[0.985] active:bg-primary-active",
              restarting && "pointer-events-none opacity-60",
            )}
          >
            <span className="flex flex-col text-left">
              <span className="text-base font-semibold leading-tight" lang="rw">
                {hasDraft ? "Komeza" : "Tangira kwiyandikisha"}
              </span>
              <span
                className="mt-0.5 text-xs font-medium leading-tight text-white/85"
                lang="en"
              >
                {hasDraft ? "Continue where you left off" : "Start registration"}
              </span>
            </span>
            <ArrowRightIcon />
          </Link>

          {showConfirm ? (
            <div
              role="group"
              aria-label="Gutangira bushya / Start again"
              className="mt-0.5 flex min-h-11 items-center gap-2"
            >
              <p className="min-w-0 flex-1 text-[0.6875rem] leading-[1.35] text-muted">
                <span lang="rw" className="font-semibold text-ink">
                  {restarting ? "Turasiba amakuru…" : "Siba amakuru wabitse?"}
                </span>{" "}
                <span lang="en">
                  {restarting ? "Erasing saved answers…" : "Erase saved answers?"}
                </span>
              </p>
              <button
                ref={confirmEraseRef}
                type="button"
                onClick={handleStartAgain}
                disabled={restarting}
                aria-label="Yego, siba amakuru / Yes, erase saved answers"
                className="inline-flex min-h-11 shrink-0 flex-col items-center justify-center rounded-lg bg-danger px-2.5 py-1 text-white transition-[background-color,transform,opacity] duration-150 ease-out hover:bg-danger-hover active:scale-[0.97] disabled:cursor-wait disabled:opacity-80"
              >
                <span className="text-xs font-semibold leading-tight" lang="rw">
                  {restarting ? "Tegereza…" : "Yego"}
                </span>
                <span className="text-[0.625rem] font-medium leading-tight text-white/85" lang="en">
                  {restarting ? "Wait…" : "Yes"}
                </span>
              </button>
              <button
                type="button"
                onClick={closeConfirm}
                disabled={restarting}
                aria-label="Reka / Cancel"
                className="inline-flex min-h-11 shrink-0 flex-col items-center justify-center rounded-lg border border-line-strong bg-surface px-2.5 py-1 text-ink transition-[background-color,transform,opacity] duration-150 ease-out hover:bg-canvas active:scale-[0.97] disabled:opacity-60"
              >
                <span className="text-xs font-semibold leading-tight" lang="rw">
                  Reka
                </span>
                <span className="text-[0.625rem] font-medium leading-tight text-muted" lang="en">
                  Cancel
                </span>
              </button>
            </div>
          ) : hasDraft ? (
            <div className="mt-0.5">
              <button
                ref={startAgainRef}
                type="button"
                onClick={openConfirm}
                className="inline-flex min-h-11 items-center text-[0.8125rem] font-semibold text-muted underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:text-primary hover:decoration-primary"
              >
                <Bi rw="Tangira bushya" en="Start again" />
              </button>
            </div>
          ) : null}

          <div className={hasDraft || showConfirm ? "mt-0.5" : "mt-1.5"}>
            <Link
              href="/status"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:decoration-primary"
            >
              <Bi rw="Reba status" en="Check status & pay" />
            </Link>
          </div>
        </section>
          </>
        )}
      </div>
    </main>
  );
}
