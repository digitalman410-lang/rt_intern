"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type {
  ApiErrorBody,
  RegistrationResponse,
  RegistrationSnapshot,
} from "@/lib/api-types";

export type RegistrationLoadState =
  | "idle"
  | "loading"
  | "ready"
  | "unauthorized"
  | "error";

export interface RegistrationAccess {
  state: RegistrationLoadState;
  registration: RegistrationSnapshot | null;
  /** Hints for the UI when access failed: not_found / unauthorized / network / server / setup. */
  problem: string | null;
  /** Reload the current registration from the server (keeps old data while refreshing). */
  refresh: () => Promise<void>;
  /** Accept a snapshot returned by lookup/proof upload and mirror `?reg=` in the URL. */
  accept: (registration: RegistrationSnapshot) => void;
  /** Called when a proof upload reports 401: fall back to the lookup form. */
  markUnauthorized: () => void;
}

function syncRegInUrl(regNumber: string): void {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("reg", regNumber);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // History unavailable: the page still works with the cookie.
  }
}

/**
 * Loads the registration referenced by `?reg=` using the signed httpOnly
 * `hsw_reg` cookie. Unauthorized/missing registrations fall back to lookup.
 */
export function useRegistrationAccess(initialRegNumber: string): RegistrationAccess {
  const initial = initialRegNumber.trim();
  const [state, setState] = useState<RegistrationLoadState>(initial ? "loading" : "idle");
  const [registration, setRegistration] = useState<RegistrationSnapshot | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const seqRef = useRef(0);
  const currentRegRef = useRef<RegistrationSnapshot | null>(null);

  useEffect(() => {
    currentRegRef.current = registration;
  }, [registration]);

  const fetchRegistration = useCallback(
    async (regNumber: string, options?: { silent?: boolean }): Promise<void> => {
      const trimmed = regNumber.trim();
      if (!trimmed) {
        setState("idle");
        return;
      }
      const seq = ++seqRef.current;
      if (!options?.silent) {
        setState("loading");
        setProblem(null);
      }
      try {
        const response = await fetch(
          `/api/registrations/${encodeURIComponent(trimmed)}`,
          { credentials: "same-origin", cache: "no-store" },
        );
        const json = (await response.json().catch(() => null)) as
          | RegistrationResponse
          | ApiErrorBody
          | null;
        if (seq !== seqRef.current) return;

        if (response.ok && json && json.ok) {
          setRegistration(json.registration);
          setProblem(null);
          setState("ready");
          syncRegInUrl(json.registration.regNumber);
          return;
        }

        const errorBody = json && json.ok === false ? json : null;
        if (response.status === 401 || response.status === 404) {
          setRegistration(null);
          setProblem(errorBody?.error === "NOT_FOUND" ? "not_found" : "unauthorized");
          setState("unauthorized");
          return;
        }
        if (response.status === 503 && errorBody?.error === "SETUP_REQUIRED") {
          setProblem(errorBody.message ?? "setup");
          setState("error");
          return;
        }
        setProblem("server");
        setState("error");
      } catch {
        if (seq !== seqRef.current) return;
        setProblem("network");
        setState("error");
      }
    },
    [],
  );

  useEffect(() => {
    if (!initial) return;
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (!cancelled) await fetchRegistration(initial);
    })();
    return () => {
      cancelled = true;
    };
  }, [initial, fetchRegistration]);

  const refresh = useCallback(async (): Promise<void> => {
    const current = currentRegRef.current;
    const target = current?.regNumber ?? initial;
    if (target) {
      await fetchRegistration(target, { silent: Boolean(current) });
    }
  }, [fetchRegistration, initial]);

  const accept = useCallback((snapshot: RegistrationSnapshot): void => {
    seqRef.current += 1;
    setRegistration(snapshot);
    setProblem(null);
    setState("ready");
    syncRegInUrl(snapshot.regNumber);
  }, []);

  const markUnauthorized = useCallback((): void => {
    seqRef.current += 1;
    setRegistration(null);
    setProblem("unauthorized");
    setState("unauthorized");
  }, []);

  return { state, registration, problem, refresh, accept, markUnauthorized };
}
