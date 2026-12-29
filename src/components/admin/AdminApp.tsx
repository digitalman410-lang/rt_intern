"use client";

import { useCallback, useEffect, useState } from "react";

import { Logo } from "@/components/brand/Logo";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { AdminDetail } from "@/components/admin/AdminDetail";
import { AdminLogin } from "@/components/admin/AdminLogin";
import {
  EMPTY_ADMIN_QUERY,
  type AdminQueryState,
} from "@/components/admin/query";
import { adminButtonSecondary } from "@/components/admin/ui";
import type { AdminInfo, AdminSessionResponse, ApiErrorBody } from "@/lib/api-types";
import { cn } from "@/lib/utils";

type SessionState = "loading" | "unauthenticated" | "authenticated" | "setup-error";

function syncRegParam(regNumber: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (regNumber) url.searchParams.set("reg", regNumber);
    else url.searchParams.delete("reg");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // History unavailable: the admin area still works without URL sync.
  }
}

interface AdminAppProps {
  logoSrc: string | null;
}

/**
 * Root of the private `/admin` area. Checks the server session first, then
 * shows the sign-in screen, the dashboard or a registration detail. All data
 * comes from protected `/api/admin/*` routes.
 */
export function AdminApp({ logoSrc }: AdminAppProps) {
  const [state, setState] = useState<SessionState>("loading");
  const [admin, setAdmin] = useState<AdminInfo | null>(null);
  const [setupMessage, setSetupMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [query, setQuery] = useState<AdminQueryState>({ ...EMPTY_ADMIN_QUERY });
  const [selectedReg, setSelectedReg] = useState<string | null>(null);

  const checkSession = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch("/api/admin/auth/session", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const json = (await response.json().catch(() => null)) as
        | AdminSessionResponse
        | ApiErrorBody
        | null;
      if (response.ok && json && json.ok) {
        setAdmin(json.admin);
        setState("authenticated");
        return;
      }
      if (response.status === 503 && json && json.ok === false) {
        setSetupMessage(json.message ?? null);
        setState("setup-error");
        return;
      }
      setState("unauthenticated");
    } catch {
      setState("unauthenticated");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (!cancelled) await checkSession();
    })();
    return () => {
      cancelled = true;
    };
  }, [checkSession]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (cancelled) return;
      const reg = new URLSearchParams(window.location.search).get("reg");
      if (reg && reg.trim()) setSelectedReg(reg.trim().toUpperCase());
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectReg = useCallback((regNumber: string | null): void => {
    setSelectedReg(regNumber);
    syncRegParam(regNumber);
  }, []);

  const handleLoggedIn = useCallback((nextAdmin: AdminInfo): void => {
    setAdmin(nextAdmin);
    setNotice(null);
    setState("authenticated");
  }, []);

  const handleUnauthorized = useCallback((): void => {
    setAdmin(null);
    setSelectedReg(null);
    setNotice("Your session has expired. Sign in again.");
    setState("unauthenticated");
    syncRegParam(null);
  }, []);

  const handleLogout = useCallback(async (): Promise<void> => {
    setLoggingOut(true);
    try {
      await fetch("/api/admin/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
    } catch {
      // Even if the request fails, clear the local admin view.
    } finally {
      setLoggingOut(false);
      setAdmin(null);
      setSelectedReg(null);
      setNotice(null);
      setState("unauthenticated");
      syncRegParam(null);
    }
  }, []);

  const handleQueryChange = useCallback((patch: Partial<AdminQueryState>): void => {
    setQuery((previous) => ({ ...previous, ...patch }));
  }, []);

  if (state === "loading") {
    return (
      <div className="flex min-h-dvh flex-col bg-canvas">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-10 pt-5 sm:px-6">
          <Logo size="sm" logoSrc={logoSrc} />
          <p role="status" className="mt-8 text-sm leading-relaxed text-muted">
            Checking admin session…
          </p>
        </div>
      </div>
    );
  }

  if (state === "setup-error") {
    return (
      <div className="flex min-h-dvh flex-col bg-canvas">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-10 pt-5 sm:px-6">
          <Logo size="sm" logoSrc={logoSrc} />
          <div
            role="alert"
            className="mt-8 rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm leading-relaxed text-danger"
          >
            <p className="font-bold">System setup required</p>
            <p className="mt-1 text-ink">
              {setupMessage ??
                "The server is missing environment configuration (MongoDB connection, session secret or SMS settings)."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setState("loading");
              void checkSession();
            }}
            className={cn(adminButtonSecondary, "mt-4 w-full")}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (state === "unauthenticated" || !admin) {
    return (
      <AdminLogin logoSrc={logoSrc} notice={notice} onLoggedIn={handleLoggedIn} />
    );
  }

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Logo size="sm" logoSrc={logoSrc} />
            <span className="hidden text-sm font-semibold text-muted sm:inline">
              HSW-2027 Admin
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <span
              className="max-w-[7.5rem] truncate text-xs font-medium text-muted sm:max-w-[14rem] sm:text-sm"
              title={`${admin.name} (${admin.email})`}
            >
              {admin.name}
            </span>
            <button
              type="button"
              onClick={() => {
                void handleLogout();
              }}
              disabled={loggingOut}
              className={cn(adminButtonSecondary, "min-h-11 px-3 py-1.5")}
            >
              {loggingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-5 sm:px-6">
        {selectedReg ? (
          <AdminDetail
            key={selectedReg}
            regNumber={selectedReg}
            adminName={admin.name}
            onBack={() => selectReg(null)}
            onUnauthorized={handleUnauthorized}
          />
        ) : (
          <AdminDashboard
            query={query}
            onQueryChange={handleQueryChange}
            onSelectReg={selectReg}
            onUnauthorized={handleUnauthorized}
          />
        )}
      </main>
    </div>
  );
}
