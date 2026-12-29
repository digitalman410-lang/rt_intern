"use client";

import { useSyncExternalStore } from "react";

import {
  getLocalDraftSnapshot,
  getServerDraftSnapshot,
  isDraftResumable,
  subscribeLocalDraft,
  type LocalDraftV1,
} from "@/lib/draft-storage";

/**
 * Reactive local draft (localStorage). Returns null during SSR/hydration and
 * re-renders after hydration once the browser snapshot is read.
 */
export function useLocalDraft(): LocalDraftV1 | null {
  return useSyncExternalStore(
    subscribeLocalDraft,
    getLocalDraftSnapshot,
    getServerDraftSnapshot,
  );
}

/** Only drafts with real content (or progress past step 1) count as resumable. */
export function useResumableLocalDraft(): LocalDraftV1 | null {
  const draft = useLocalDraft();
  return isDraftResumable(draft) ? draft : null;
}
