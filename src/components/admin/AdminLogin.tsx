"use client";

import { useState, type FormEvent } from "react";

import { Logo } from "@/components/brand/Logo";
import { adminButtonPrimary, adminInputClass, adminLabelClass, FieldError } from "@/components/admin/ui";
import type { AdminInfo, AdminSessionResponse, ApiErrorBody } from "@/lib/api-types";
import { cn } from "@/lib/utils";

interface AdminLoginProps {
  logoSrc: string | null;
  notice?: string | null;
  onLoggedIn: (admin: AdminInfo) => void;
}

type LoginErrorBody = ApiErrorBody & {
  fieldErrors?: Record<string, string>;
  retryAfterSeconds?: number;
};

/**
 * Private admin sign-in screen. No public page links here; the account is
 * created from environment variables with `npm run seed:admin`.
 */
export function AdminLogin({ logoSrc, notice, onLoggedIn }: AdminLoginProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const nextFieldErrors: Record<string, string> = {};
    if (!email.trim()) nextFieldErrors.email = "Enter your admin email.";
    if (!password) nextFieldErrors.password = "Enter your password.";
    setFieldErrors(nextFieldErrors);
    setError(null);
    if (Object.keys(nextFieldErrors).length > 0) return;

    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const json = (await response.json().catch(() => null)) as
        | AdminSessionResponse
        | LoginErrorBody
        | null;

      if (response.ok && json && json.ok) {
        onLoggedIn(json.admin);
        return;
      }

      const errorBody = json && json.ok === false ? json : null;
      if (response.status === 400 && errorBody?.fieldErrors) {
        setFieldErrors(errorBody.fieldErrors);
        setError("Check the highlighted fields.");
      } else if (response.status === 401) {
        setError("Incorrect email or password.");
      } else if (response.status === 429) {
        const wait = errorBody?.retryAfterSeconds ?? 60;
        const waitText =
          wait >= 60 ? `${Math.ceil(wait / 60)} minute${Math.ceil(wait / 60) === 1 ? "" : "s"}` : `${wait} seconds`;
        setError(`Too many sign-in attempts. Try again in ${waitText}.`);
      } else if (response.status === 503 && errorBody?.error === "SETUP_REQUIRED") {
        setError(errorBody.message ?? "System setup required.");
      } else if (response.status >= 500) {
        setError("The server could not sign you in. Check the server logs and try again.");
      } else {
        setError("Sign-in failed. Please try again.");
      }
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-10 pt-5 sm:px-6">
        <Logo size="sm" logoSrc={logoSrc} />

        <main className="mt-8">
          <div className="rounded-xl border border-line bg-surface p-5 shadow-card sm:p-6">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-primary">
              HSW-2027 · Private area
            </p>
            <h1 className="mt-1 text-2xl font-bold leading-tight tracking-tight text-ink">
              Admin sign in
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Manage registrations, payment proofs and decisions. This area is not linked
              publicly.
            </p>

            {notice ? (
              <div
                role="status"
                className="mt-4 rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm leading-relaxed text-warning"
              >
                {notice}
              </div>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-danger/30 bg-danger-soft p-3 text-sm font-medium leading-relaxed text-danger"
              >
                {error}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
              <div>
                <label htmlFor="admin-email" className={adminLabelClass}>
                  Email
                </label>
                <input
                  id="admin-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((previous) => {
                        const next = { ...previous };
                        delete next.email;
                        return next;
                      });
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? "admin-email-error" : undefined}
                  className={cn(adminInputClass, "mt-1.5")}
                  maxLength={254}
                  required
                />
                <FieldError id="admin-email-error" message={fieldErrors.email} />
              </div>

              <div>
                <label htmlFor="admin-password" className={adminLabelClass}>
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="admin-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (fieldErrors.password) {
                        setFieldErrors((previous) => {
                          const next = { ...previous };
                          delete next.password;
                          return next;
                        });
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? "admin-password-error" : undefined}
                    className={cn(adminInputClass, "pr-20")}
                    maxLength={200}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute inset-y-0 right-1 inline-flex min-h-11 items-center rounded-lg px-3 text-xs font-semibold text-primary hover:bg-primary-soft"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                <FieldError id="admin-password-error" message={fieldErrors.password} />
              </div>

              <button type="submit" disabled={submitting} className={cn(adminButtonPrimary, "w-full")}>
                {submitting ? "Signing in…" : "Sign in"}
              </button>
            </form>
          </div>

          <p className="mt-5 text-center text-xs leading-relaxed text-subtle">
            RTGroup · HSW-2027 Hands-on Skills Workshop
          </p>
        </main>
      </div>
    </div>
  );
}
