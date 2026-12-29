"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  FormProvider,
  useForm,
  useWatch,
  type Control,
  type FieldErrors,
} from "react-hook-form";

import { Bi } from "@/components/i18n/Bi";
import type {
  ApiErrorBody,
  DraftGetResponse,
  DraftPutResponse,
  DraftSnapshot,
  RegistrationSubmitResponse,
} from "@/lib/api-types";
import {
  DRAFT_LOCAL_DEBOUNCE_MS,
  DRAFT_SYNC_IDLE_MS,
  MAX_FORM_STEP,
} from "@/lib/constants";
import {
  clearLocalDraft,
  createLocalDraft,
  isDraftResumable,
  readLocalDraft,
  sanitizeDraftData,
  saveLocalDraft,
  type LocalDraftV1,
} from "@/lib/draft-storage";
import {
  emptyFormValues,
  formHasAnyData,
  type FormValues,
} from "@/lib/form-defaults";
import {
  FORM_STEPS,
  STEP_FIELDS,
  formSchema,
  type FormStep,
} from "@/lib/schemas";
import { setFlashToast } from "@/lib/site-notifications";
import { cn } from "@/lib/utils";

import { FormProgress } from "./FormProgress";
import { StepAcademic } from "./StepAcademic";
import { StepDepartment } from "./StepDepartment";
import { StepPersonal } from "./StepPersonal";
import { StepPractical } from "./StepPractical";
import { StepReview } from "./StepReview";
import { STEP_META } from "./step-meta";

const primaryButtonClass =
  "inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-white shadow-card transition-[background-color,transform,opacity] duration-150 ease-out hover:bg-primary-hover active:scale-[0.985] active:bg-primary-active disabled:cursor-wait disabled:opacity-70";
const secondaryButtonClass =
  "inline-flex min-h-12 items-center justify-center rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-ink transition-colors duration-150 hover:bg-canvas active:bg-line/40";

interface InitialFormState {
  values: FormValues;
  step: FormStep;
  version: number;
  updatedAtMs: number;
  /** True when a resumable local draft was restored. */
  restored: boolean;
  /** True when `?new=1` asked for a blank form (skip server restore). */
  freshRequested: boolean;
}

function parseStepParam(value: string | null): FormStep | null {
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_FORM_STEP) {
    return null;
  }
  return parsed as FormStep;
}

/**
 * Resolve the starting values on the client (localStorage is not available on
 * the server):
 * - `?new=1` starts a blank form (used after "Start again").
 * - A valid local draft is restored at `?step=N` when provided, otherwise at
 *   the step saved in the draft.
 * - Without a usable draft the form starts blank at step 1; a draft linked to
 *   this device's httpOnly cookie is looked up in the background on mount.
 */
function resolveInitialState(searchParams: URLSearchParams): InitialFormState {
  const freshRequested = searchParams.get("new") === "1";
  const blank = (): InitialFormState => ({
    values: { ...emptyFormValues },
    step: 1,
    version: 0,
    updatedAtMs: 0,
    restored: false,
    freshRequested,
  });

  if (freshRequested) return blank();

  const draft = readLocalDraft();
  if (!isDraftResumable(draft)) return blank();

  const requestedStep = parseStepParam(searchParams.get("step"));

  return {
    values: { ...emptyFormValues, ...draft.data },
    step: requestedStep ?? (draft.currentStep as FormStep),
    version: draft.version,
    updatedAtMs: Date.parse(draft.updatedAt) || 0,
    restored: true,
    freshRequested: false,
  };
}

interface SubmitErrorMessage {
  rw: string;
  en: string;
}

function submitErrorMessage(
  status: number,
  body: ApiErrorBody | null,
): SubmitErrorMessage {
  if (status === 429) {
    const seconds = body?.retryAfterSeconds ?? 60;
    return {
      rw: `Abasabye ari benshi. Ongera ugerageze nyuma ya ${seconds} amasegonda.`,
      en: `Too many attempts. Please try again in ${seconds} seconds.`,
    };
  }
  if (status === 503 && body?.error === "SETUP_REQUIRED") {
    return {
      rw: "Sisitemu ntabwo yiteguye. Saba umuyobozi kuyishyiraho.",
      en: body.message ?? "System setup is required. Ask the administrator to finish setup.",
    };
  }
  if (status === 400 && body?.error === "INVALID_BODY") {
    return {
      rw: "Hari amakuru y'ifishi atari yo. Subira ugenzure ibisubizo byawe.",
      en: "Some answers are not valid anymore. Please review the form and try again.",
    };
  }
  return {
    rw: "Ntitwishoboye kohereza ifishi. Ongera ugerageze.",
    en: "We could not submit your registration. Please try again.",
  };
}

/** Ask the server to forget this device's draft (also clears the cookie). */
function deleteServerDraft(): void {
  try {
    void fetch("/api/draft", {
      method: "DELETE",
      credentials: "same-origin",
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Network unavailable — nothing to clean up.
  }
}

function ButtonLabel({
  rw,
  en,
  light = false,
}: {
  rw: string;
  en: string;
  light?: boolean;
}) {
  return (
    <span className="flex flex-col items-center">
      <span
        lang="rw"
        className={cn(
          "text-sm font-semibold leading-tight",
          light ? "text-white" : "text-ink",
        )}
      >
        {rw}
      </span>
      <span
        lang="en"
        className={cn(
          "mt-0.5 text-xs font-medium leading-tight",
          light ? "text-white/85" : "text-muted",
        )}
      >
        {en}
      </span>
    </span>
  );
}

/**
 * Watches form values and debounces localStorage saves (500 ms after the last
 * change) plus idle server syncs (3 s after the last change). Kept in its own
 * component so typing only re-renders this bridge, not the whole form.
 */
interface DraftAutosaveProps {
  control: Control<FormValues>;
  /** Persist the current values locally (debounced target). */
  persistDraft: () => void;
  /** Called on every value change: clears notices and schedules idle sync. */
  onValuesChanged: () => void;
  /** Shared with the parent so step changes can cancel a pending debounce. */
  pendingRef: { current: boolean };
  timerRef: { current: number | null };
  /**
   * Canonical serialized values last seen by this bridge. Shared so a
   * programmatic `reset()` (adopting a newer server draft) can be recorded
   * first and not mistaken for a user edit.
   */
  lastSerializedRef: { current: string | null };
}

function DraftAutosave({
  control,
  persistDraft,
  onValuesChanged,
  pendingRef,
  timerRef,
  lastSerializedRef,
}: DraftAutosaveProps) {
  const values = useWatch({ control });
  // Canonical key order so equal data never looks like a change.
  const serialized = JSON.stringify(sanitizeDraftData(values));

  useEffect(() => {
    if (lastSerializedRef.current === null) {
      lastSerializedRef.current = serialized;
      return;
    }
    if (lastSerializedRef.current === serialized) return;

    lastSerializedRef.current = serialized;
    onValuesChanged();
    pendingRef.current = true;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      pendingRef.current = false;
      persistDraft();
    }, DRAFT_LOCAL_DEBOUNCE_MS);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [serialized, persistDraft, onValuesChanged, pendingRef, timerRef, lastSerializedRef]);

  return null;
}

/**
 * Five-step bilingual registration form.
 * - Shared Zod schema validates each step (and the whole form on submit).
 * - Answers autosave to localStorage 500 ms after the last change and
 *   immediately on step changes (60-day expiry, versioned draft).
 * - The same versioned draft syncs to the server through the httpOnly device
 *   cookie: immediately on step changes and after 3 s of inactivity. Newest
 *   `updatedAt` wins if another tab/device wrote a newer draft.
 * - A draft linked to this device's cookie is restored on mount when it is
 *   newer than (or missing from) localStorage.
 * - Submission and payment arrive in Phase 5.
 */
export function RegistrationForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [initial] = useState(() => resolveInitialState(searchParams));
  const [currentStep, setCurrentStep] = useState<FormStep>(initial.step);
  const [submitError, setSubmitError] = useState<SubmitErrorMessage | null>(null);

  const form = useForm<FormValues>({
    defaultValues: initial.values,
    resolver: zodResolver(formSchema),
    mode: "onTouched",
  });
  const {
    control,
    trigger,
    handleSubmit,
    getValues,
    setFocus,
    reset,
    formState: { isSubmitting },
  } = form;

  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousStepRef = useRef<FormStep>(initial.step);
  const stepRef = useRef<FormStep>(initial.step);
  const pendingFocusRef = useRef<keyof FormValues | null>(null);
  const versionRef = useRef(initial.version);
  const lastUpdatedAtRef = useRef(initial.updatedAtMs);
  const advancingRef = useRef(false);
  const submittedRef = useRef(false);
  const pendingSaveRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const lastSerializedRef = useRef<string | null>(null);

  // Server sync state
  const latestLocalRef = useRef<LocalDraftV1 | null>(null);
  const lastSyncedUpdatedAtRef = useRef(0);
  const syncTimerRef = useRef<number | null>(null);
  const syncSeqRef = useRef(0);
  const adoptSeqRef = useRef(0);

  const cancelPendingSave = useCallback(() => {
    pendingSaveRef.current = false;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const cancelSyncTimer = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
  }, []);

  /**
   * Write the current form state to localStorage (or clear an empty step-1
   * draft, locally and on the server). Does not talk to the server otherwise.
   */
  const persistLocalDraft = useCallback(
    (stepOverride?: FormStep): LocalDraftV1 | null => {
      const step = stepOverride ?? stepRef.current;
      const cleaned = sanitizeDraftData(getValues());

      if (step === 1 && !formHasAnyData(cleaned)) {
        clearLocalDraft();
        latestLocalRef.current = null;
        // An intentionally emptied step-1 form must not come back from the
        // server on the next visit.
        deleteServerDraft();
        return null;
      }

      versionRef.current += 1;
      const updatedAtMs = Math.max(Date.now(), lastUpdatedAtRef.current + 1);
      lastUpdatedAtRef.current = updatedAtMs;

      const draft = createLocalDraft(cleaned, step, {
        version: versionRef.current,
        updatedAt: new Date(updatedAtMs).toISOString(),
      });
      saveLocalDraft(draft);
      latestLocalRef.current = draft;
      return draft;
    },
    [getValues],
  );

  /**
   * Replace the form with a draft that won on the server (newer `updatedAt`).
   * Refuses when the student has edited the form since the compared snapshot.
   */
  const adoptServerDraft = useCallback(
    (
      server: DraftSnapshot,
      guard?: { expectedVersion: number; expectedSerialized: string },
    ): boolean => {
      if (pendingSaveRef.current) return false;
      if (guard) {
        if (versionRef.current !== guard.expectedVersion) return false;
        if (
          JSON.stringify(sanitizeDraftData(getValues())) !== guard.expectedSerialized
        ) {
          return false;
        }
      }

      const step = Math.min(
        Math.max(Math.trunc(server.currentStep), 1),
        MAX_FORM_STEP,
      ) as FormStep;
      const cleaned = sanitizeDraftData(server.data);
      const updatedAtMs = Date.parse(server.updatedAt) || Date.now();
      const values: FormValues = { ...emptyFormValues, ...cleaned };

      cancelPendingSave();
      cancelSyncTimer();
      pendingFocusRef.current = null;
      versionRef.current = server.version;
      lastUpdatedAtRef.current = updatedAtMs;
      stepRef.current = step;
      lastSyncedUpdatedAtRef.current = updatedAtMs;

      const draft = createLocalDraft(cleaned, step, {
        version: server.version,
        updatedAt: new Date(updatedAtMs).toISOString(),
      });
      latestLocalRef.current = draft;
      saveLocalDraft(draft);

      // Record the values being loaded so the autosave bridge does not treat
      // this programmatic reset as a fresh local edit and sync it back.
      lastSerializedRef.current = JSON.stringify(sanitizeDraftData(values));
      reset(values);
      setCurrentStep(step);
      return true;
    },
    [cancelPendingSave, cancelSyncTimer, getValues, reset],
  );

  /** PUT the snapshot; adopt the server copy if a newer one won. */
  const sendDraft = useCallback(
    async (draft: LocalDraftV1, keepalive = false): Promise<void> => {
      const seq = ++syncSeqRef.current;
      try {
        const response = await fetch("/api/draft", {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: draft.data,
            currentStep: draft.currentStep,
            version: draft.version,
            updatedAt: draft.updatedAt,
          }),
          keepalive,
        });
        if (!response.ok) return;

        const json = (await response.json()) as DraftPutResponse;
        if (!json?.draft) return;

        const serverMs = Date.parse(json.draft.updatedAt);
        if (json.applied) {
          if (serverMs > lastSyncedUpdatedAtRef.current) {
            lastSyncedUpdatedAtRef.current = serverMs;
          }
          return;
        }

        // The server kept a newer draft (e.g. another tab synced later).
        if (!(serverMs > Date.parse(draft.updatedAt))) return;
        if (seq < adoptSeqRef.current) return;
        adoptSeqRef.current = seq;
        adoptServerDraft(json.draft, {
          expectedVersion: draft.version,
          expectedSerialized: JSON.stringify(draft.data),
        });
      } catch {
        // Offline / server unreachable: the local draft keeps working and the
        // next change, `online` event or page hide retries the sync.
      }
    },
    [adoptServerDraft],
  );

  /** Persist any pending debounced local save, returning the latest draft. */
  const flushLocalIfPending = useCallback((): LocalDraftV1 | null => {
    if (!pendingSaveRef.current) return latestLocalRef.current;
    cancelPendingSave();
    return persistLocalDraft();
  }, [cancelPendingSave, persistLocalDraft]);

  /** Flush local changes and send them to the server if they are not synced. */
  const syncLatestIfNeeded = useCallback(
    (keepalive = false): void => {
      const draft = flushLocalIfPending();
      if (!draft) return;
      if (Date.parse(draft.updatedAt) > lastSyncedUpdatedAtRef.current) {
        void sendDraft(draft, keepalive);
      }
    },
    [flushLocalIfPending, sendDraft],
  );

  /** 3 s after the last change, sync the latest draft (typing idle sync). */
  const scheduleIdleSync = useCallback((): void => {
    cancelSyncTimer();
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      syncLatestIfNeeded(false);
    }, DRAFT_SYNC_IDLE_MS);
  }, [cancelSyncTimer, syncLatestIfNeeded]);

  const handleValuesChanged = useCallback((): void => {
    setSubmitError(null);
    scheduleIdleSync();
  }, [scheduleIdleSync]);

  /** Compare the mount-time snapshot with the server draft (newest wins). */
  const reconcileWithServer = useCallback(
    (server: DraftSnapshot | null): void => {
      const initialSerialized = JSON.stringify(sanitizeDraftData(initial.values));
      const isUntouched = () =>
        versionRef.current === initial.version &&
        !pendingSaveRef.current &&
        JSON.stringify(sanitizeDraftData(getValues())) === initialSerialized;
      if (!isUntouched()) return;

      if (server) {
        const serverMs = Date.parse(server.updatedAt) || 0;
        const localMs = initial.restored ? initial.updatedAtMs : 0;

        if (serverMs > localMs) {
          const cleaned = sanitizeDraftData(server.data);
          const resumable = server.currentStep > 1 || formHasAnyData(cleaned);
          if (resumable) {
            adoptServerDraft(server, {
              expectedVersion: initial.version,
              expectedSerialized: initialSerialized,
            });
            return;
          }
        }

        lastSyncedUpdatedAtRef.current = serverMs;
        const local = initial.restored ? readLocalDraft() : null;
        if (local && initial.updatedAtMs > serverMs) {
          latestLocalRef.current = local;
          void sendDraft(local);
        }
        return;
      }

      // No server draft linked to this device yet: upload a restored local one.
      const local = initial.restored ? readLocalDraft() : null;
      if (local) {
        latestLocalRef.current = local;
        void sendDraft(local);
      }
    },
    [adoptServerDraft, getValues, initial, sendDraft],
  );

  // Track the latest step for debounced/unmount saves.
  useEffect(() => {
    stepRef.current = currentStep;
  }, [currentStep]);

  // On mount (not for `?new=1`): look up the draft linked to this device's
  // httpOnly cookie. A newer server draft wins; a restored local draft that is
  // newer (or has no server copy) is uploaded.
  useEffect(() => {
    if (initial.freshRequested) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/draft", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!response.ok || cancelled) return;
        const json = (await response.json()) as DraftGetResponse;
        if (cancelled) return;
        reconcileWithServer(json?.draft ?? null);
      } catch {
        // Offline or server not ready: the local draft remains usable.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initial, reconcileWithServer]);

  // Flush pending local saves + syncs when the page is hidden, when the
  // connection returns and when leaving the form within the app.
  useEffect(() => {
    const handlePageHide = () => {
      if (submittedRef.current) return;
      syncLatestIfNeeded(true);
    };
    const handleOnline = () => {
      if (submittedRef.current) return;
      const draft = latestLocalRef.current ?? readLocalDraft();
      if (draft && Date.parse(draft.updatedAt) > lastSyncedUpdatedAtRef.current) {
        latestLocalRef.current = draft;
        void sendDraft(draft);
      }
    };
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("online", handleOnline);
      if (!submittedRef.current) syncLatestIfNeeded(true);
    };
  }, [sendDraft, syncLatestIfNeeded]);

  // Mirror the visible step in `?step=` (replaceState: no extra history entry)
  // and drop the one-off `?new=1` flag once it has been consumed, so a reload
  // reopens the step the student was on instead of a stale query string.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (currentStep === 1) {
      url.searchParams.delete("step");
    } else {
      url.searchParams.set("step", String(currentStep));
    }
    url.searchParams.delete("new");
    const next = `${url.pathname}${url.search}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) {
      window.history.replaceState(null, "", next);
    }
  }, [currentStep]);

  // On step change: scroll to the top and move focus to the step heading.
  useEffect(() => {
    if (previousStepRef.current === currentStep) return;
    previousStepRef.current = currentStep;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    headingRef.current?.focus({ preventScroll: true });
  }, [currentStep]);

  // When a validation jump lands on another step, focus its first invalid field.
  useEffect(() => {
    const field = pendingFocusRef.current;
    if (!field) return;
    pendingFocusRef.current = null;
    setFocus(field);
  }, [currentStep, setFocus]);

  function goToStep(nextStep: FormStep) {
    setSubmitError(null);
    cancelPendingSave();
    cancelSyncTimer();
    stepRef.current = nextStep;
    const draft = persistLocalDraft(nextStep);
    if (draft) void sendDraft(draft);
    if (nextStep !== currentStep) setCurrentStep(nextStep);
  }

  function handleBack() {
    if (currentStep > 1) {
      goToStep((currentStep - 1) as FormStep);
    }
  }

  const onFinalValid = async (values: FormValues) => {
    if (submittedRef.current) return;
    setSubmitError(null);
    try {
      const response = await fetch("/api/registrations", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = (await response.json().catch(() => null)) as
        | RegistrationSubmitResponse
        | ApiErrorBody
        | null;

      if (!response.ok || !json || json.ok !== true) {
        const errorBody = json && json.ok === false ? json : null;
        setSubmitError(submitErrorMessage(response.status, errorBody));
        return;
      }

      // Submission succeeded: the server already deleted the draft and
      // cleared its cookie; clear local data and stop all draft syncing.
      submittedRef.current = true;
      cancelPendingSave();
      cancelSyncTimer();
      latestLocalRef.current = null;
      lastSyncedUpdatedAtRef.current = Number.MAX_SAFE_INTEGER;
      clearLocalDraft();
      setFlashToast({
        tone: "info",
        title: "Ifishi yakiriwe / Registration received",
        body: `Nimero yawe ni ${json.registration.regNumber}. Ohereza icyemezo cy'ubwishyu kugira ngo twemeze iyandikishwa. / Your registration number is ${json.registration.regNumber}. Upload your payment proof to continue.`,
      });
      router.push(json.nextPath);
    } catch {
      setSubmitError({
        rw: "Ntibishoboka kugera kuri seriveri. Ongera ugerageze.",
        en: "Could not reach the server. Please try again.",
      });
    }
  };

  const onFinalInvalid = (errors: FieldErrors<FormValues>) => {
    for (const step of FORM_STEPS) {
      const field = STEP_FIELDS[step].find((name) => Boolean(errors[name]));
      if (field) {
        if (step !== currentStep) {
          pendingFocusRef.current = field;
          goToStep(step);
        }
        return;
      }
    }
  };

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (currentStep < MAX_FORM_STEP) {
      if (advancingRef.current) return;
      advancingRef.current = true;
      try {
        const fields = [...STEP_FIELDS[currentStep]] as (keyof FormValues)[];
        const valid = await trigger(fields, { shouldFocus: true, shouldTouch: true });
        if (valid) goToStep((currentStep + 1) as FormStep);
      } finally {
        advancingRef.current = false;
      }
      return;
    }

    await handleSubmit(onFinalValid, onFinalInvalid)(event);
  }

  const meta = STEP_META[currentStep];

  return (
    <FormProvider {...form}>
      <DraftAutosave
        control={control}
        persistDraft={persistLocalDraft}
        onValuesChanged={handleValuesChanged}
        pendingRef={pendingSaveRef}
        timerRef={saveTimerRef}
        lastSerializedRef={lastSerializedRef}
      />
      <div className="flex flex-1 flex-col pt-3">
        <FormProgress step={currentStep} />

        <form
          noValidate
          onSubmit={handleFormSubmit}
          aria-labelledby="form-step-heading"
          className="flex flex-1 flex-col"
        >
          <div key={currentStep} className="step-enter flex flex-1 flex-col">
            <h1
              ref={headingRef}
              id="form-step-heading"
              tabIndex={-1}
              className="mt-4 text-[1.625rem] font-bold leading-[1.15] tracking-tight text-ink outline-none"
            >
              <span lang="rw">{meta.titleRw}</span>{" "}
              <span aria-hidden="true" className="font-normal text-subtle">
                /
              </span>{" "}
              <span lang="en" className="text-primary">
                {meta.titleEn}
              </span>
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              <span lang="rw">{meta.descRw}</span>{" "}
              <span lang="en">{meta.descEn}</span>
            </p>

            {currentStep === 1 ? <StepPersonal /> : null}
            {currentStep === 2 ? <StepAcademic /> : null}
            {currentStep === 3 ? <StepDepartment /> : null}
            {currentStep === 4 ? <StepPractical /> : null}
            {currentStep === 5 ? <StepReview onEdit={goToStep} /> : null}

            {submitError ? (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-danger/30 bg-danger-soft p-4"
              >
                <p className="text-sm font-semibold leading-relaxed text-danger">
                  <Bi rw={submitError.rw} en={submitError.en} />
                </p>
              </div>
            ) : null}

            <div className="mt-7 border-t border-line pt-5">
              {currentStep === 5 ? (
                <div className="space-y-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={cn(primaryButtonClass, "w-full")}
                  >
                    <ButtonLabel
                      rw={isSubmitting ? "Tegereza…" : "Ohereza kwiyandikisha"}
                      en={isSubmitting ? "Please wait…" : "Submit registration"}
                      light
                    />
                  </button>
                  <button
                    type="button"
                    onClick={handleBack}
                    disabled={isSubmitting}
                    className={cn(secondaryButtonClass, "w-full")}
                  >
                    <ButtonLabel rw="Subira inyuma" en="Back" />
                  </button>
                </div>
              ) : (
                <div className="flex items-stretch gap-3">
                  {currentStep > 1 ? (
                    <button
                      type="button"
                      onClick={handleBack}
                      className={cn(secondaryButtonClass, "shrink-0 px-3.5")}
                    >
                      <ButtonLabel rw="Subira inyuma" en="Back" />
                    </button>
                  ) : null}
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={cn(primaryButtonClass, "min-w-0 flex-1")}
                  >
                    <ButtonLabel rw="Komeza" en="Continue" light />
                  </button>
                </div>
              )}
            </div>
          </div>
        </form>

        <p className="mt-4 text-center text-xs leading-relaxed text-subtle">
          <Bi
            rw="Amakuru yawe abikwa muri iyi mudasobwa kandi agahoraho 60 iminsi."
            en="Your answers are saved on this device and kept for 60 days."
          />
        </p>
      </div>
    </FormProvider>
  );
}
