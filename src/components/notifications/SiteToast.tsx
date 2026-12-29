"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import type { ToastTone } from "@/lib/site-notifications";

export interface ToastItem {
  id: string;
  tone?: ToastTone;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}

const AUTO_DISMISS_MS = 9_000;

const TONE_STYLES: Record<ToastTone, string> = {
  info: "border-primary/35 bg-surface text-ink",
  success: "border-success/35 bg-success-soft text-ink",
  warning: "border-warning/35 bg-warning-soft text-ink",
  danger: "border-danger/35 bg-danger-soft text-ink",
};

const TONE_ACCENTS: Record<ToastTone, string> = {
  info: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};

/**
 * Small toast queue for on-site push-style notifications. Each toast is
 * dismissible, auto-dismisses after 9 seconds and never blocks page clicks
 * outside the toast card.
 */
export function useToastQueue() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string): void => {
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const pushToast = useCallback(
    (toast: ToastItem): void => {
      setToasts((previous) => [...previous.filter((item) => item.id !== toast.id), toast]);
      const existing = timersRef.current.get(toast.id);
      if (existing !== undefined) window.clearTimeout(existing);
      const timer = window.setTimeout(() => {
        setToasts((previous) => previous.filter((item) => item.id !== toast.id));
        timersRef.current.delete(toast.id);
      }, AUTO_DISMISS_MS);
      timersRef.current.set(toast.id, timer);
    },
    [],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  return { toasts, pushToast, dismissToast };
}

export function SiteToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-50 mx-auto flex w-auto max-w-sm flex-col gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:mx-0 sm:w-[24rem] sm:max-w-[calc(100vw-2.5rem)]"
    >
      {toasts.map((toast) => {
        const tone: ToastTone = toast.tone ?? "info";
        return (
          <div
            key={toast.id}
            role="status"
            className={cn(
              "pointer-events-auto flex items-start gap-3 rounded-xl border bg-surface p-3.5 shadow-card",
              TONE_STYLES[tone],
            )}
          >
            <span
              aria-hidden="true"
              className={cn("mt-1 h-2.5 w-2.5 shrink-0 rounded-full", TONE_ACCENTS[tone])}
            />
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-bold leading-snug text-ink">
                {toast.title}
              </p>
              {toast.body ? (
                <p className="mt-1 break-words text-[0.8125rem] leading-relaxed text-muted">
                  {toast.body}
                </p>
              ) : null}
              {toast.actionLabel && toast.onAction ? (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    onDismiss(toast.id);
                  }}
                  className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline decoration-primary/40 underline-offset-4"
                >
                  {toast.actionLabel}
                </button>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="-mr-1 -mt-1 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-lg leading-none text-muted transition-colors hover:bg-canvas hover:text-ink"
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
