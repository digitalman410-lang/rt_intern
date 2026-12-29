import { DRAFT_TTL_MS, MAX_FORM_STEP } from "./constants";
import {
  FORM_FIELD_KEYS,
  emptyFormValues,
  formHasAnyData,
  type FormValues,
} from "./form-defaults";

/**
 * Local (localStorage) draft persistence for the registration form.
 *
 * Contract shared with the form and server sync (phases 3–4):
 * - `schemaVersion: 1`
 * - `data`: the full form state, including half-typed / invalid values
 * - `currentStep`: 1..5
 * - `updatedAt`: ISO timestamp of the last local change (newest wins on sync)
 * - `version`: monotonic counter incremented on each local change
 *
 * Drafts older than 60 days are treated as expired and ignored, mirroring the
 * server-side TTL. All access is guarded so it is safe during SSR.
 */

export const DRAFT_STORAGE_KEY = "hsw.draft.v1";
export const DRAFT_CHANGE_EVENT = "hsw:draft-change";

export interface LocalDraftV1 {
  schemaVersion: 1;
  data: FormValues;
  currentStep: number;
  updatedAt: string;
  version: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Keep only known fields with primitive values; merge over empty defaults. */
export function sanitizeDraftData(input: unknown): FormValues {
  const data: FormValues = { ...emptyFormValues };
  if (!isRecord(input)) return data;

  const target = data as unknown as Record<string, string | boolean>;
  const defaults = emptyFormValues as unknown as Record<string, string | boolean>;

  for (const key of FORM_FIELD_KEYS) {
    const value = input[key];
    if (typeof defaults[key] === "boolean") {
      if (typeof value === "boolean") target[key] = value;
    } else if (typeof value === "string") {
      target[key] = value;
    }
  }
  // Payment is Pay now only. Migrate older drafts that chose PAY_LATER or
  // left the choice empty so the single payment option stays selected.
  data.paymentChoice = "PAY_NOW";
  return data;
}

function isExpired(updatedAtMs: number, now: number = Date.now()): boolean {
  return now - updatedAtMs > DRAFT_TTL_MS;
}

/** Parse + validate a raw JSON string into a normalized local draft, or null. */
export function parseLocalDraft(raw: string | null, now: number = Date.now()): LocalDraftV1 | null {
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isRecord(parsed)) return null;
  if (parsed.schemaVersion !== 1) return null;

  const currentStep = parsed.currentStep;
  if (
    typeof currentStep !== "number" ||
    !Number.isInteger(currentStep) ||
    currentStep < 1 ||
    currentStep > MAX_FORM_STEP
  ) {
    return null;
  }

  const version = parsed.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 0) {
    return null;
  }

  const updatedAt = parsed.updatedAt;
  if (typeof updatedAt !== "string") return null;
  const updatedAtMs = Date.parse(updatedAt);
  if (Number.isNaN(updatedAtMs)) return null;
  if (isExpired(updatedAtMs, now)) return null;

  return {
    schemaVersion: 1,
    data: sanitizeDraftData(parsed.data),
    currentStep,
    updatedAt: new Date(updatedAtMs).toISOString(),
    version,
  };
}

/* ── Snapshot cache for useSyncExternalStore ─────────────────────────────── */

let cachedRaw: string | null | undefined;
let cachedDraft: LocalDraftV1 | null = null;

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(DRAFT_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Stable snapshot getter for useSyncExternalStore: returns the same object
 * while the underlying localStorage string is unchanged.
 */
export function getLocalDraftSnapshot(): LocalDraftV1 | null {
  if (typeof window === "undefined") return null;
  const raw = readRaw();
  if (raw === cachedRaw) return cachedDraft;

  cachedRaw = raw;
  cachedDraft = parseLocalDraft(raw);
  return cachedDraft;
}

/** Server render + hydration snapshot: no draft is visible until after hydration. */
export function getServerDraftSnapshot(): LocalDraftV1 | null {
  return null;
}

function emitDraftChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(DRAFT_CHANGE_EVENT));
}

export function subscribeLocalDraft(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === DRAFT_STORAGE_KEY) onChange();
  };

  window.addEventListener(DRAFT_CHANGE_EVENT, onChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(DRAFT_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", handleStorage);
  };
}

/* ── Mutations ───────────────────────────────────────────────────────────── */

/** Persist a draft locally. Returns false when storage is unavailable/full. */
export function saveLocalDraft(draft: LocalDraftV1): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = JSON.stringify(draft);
    window.localStorage.setItem(DRAFT_STORAGE_KEY, raw);
    cachedRaw = raw;
    cachedDraft = parseLocalDraft(raw) ?? draft;
  } catch {
    return false;
  }
  emitDraftChange();
  return true;
}

/** Remove the local draft (used by "Start again" and after submission). */
export function clearLocalDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Storage unavailable — nothing to clear.
  }
  cachedRaw = null;
  cachedDraft = null;
  emitDraftChange();
}

/** Convenience reader for non-React code paths. */
export function readLocalDraft(): LocalDraftV1 | null {
  return getLocalDraftSnapshot();
}

/** A draft is worth resuming if it is past step 1 or contains any answer. */
export function isDraftResumable(draft: LocalDraftV1 | null): draft is LocalDraftV1 {
  if (!draft) return false;
  return draft.currentStep > 1 || formHasAnyData(draft.data);
}

/** Build a fresh draft object for the given form state. */
export function createLocalDraft(
  data: FormValues,
  currentStep: number,
  options: { version: number; updatedAt?: string },
): LocalDraftV1 {
  return {
    schemaVersion: 1,
    data,
    currentStep: Math.min(Math.max(Math.trunc(currentStep), 1), MAX_FORM_STEP),
    updatedAt: options.updatedAt ?? new Date().toISOString(),
    version: options.version,
  };
}
