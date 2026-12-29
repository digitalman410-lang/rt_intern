"use client";

import { useEffect, useRef } from "react";

import { useToastQueue } from "@/components/notifications/SiteToast";
import type { RegistrationSnapshot } from "@/lib/api-types";
import {
  consumeFlashToast,
  showBrowserNotification,
  type ToastTone,
} from "@/lib/site-notifications";

import type { RegistrationLoadState } from "./use-registration";

const POLL_INTERVAL_MS = 15_000;

function snapshotKey(registration: RegistrationSnapshot): string {
  return [
    registration.status,
    registration.paymentVerified ? "1" : "0",
    registration.payment.rejectionReason ?? "",
    registration.payment.transactionId ?? "",
  ].join("|");
}

interface StatusNotification {
  tone: ToastTone;
  title: string;
  body: string;
}

function notificationForChange(
  registration: RegistrationSnapshot,
  previousKey: string,
): StatusNotification | null {
  const [previousStatus = "", previousVerified = ""] = previousKey.split("|");
  switch (registration.status) {
    case "PAYMENT_SUBMITTED":
      if (registration.paymentVerified && previousVerified !== "1") {
        return {
          tone: "success",
          title: "Ubwishyu bwagenzuwe / Payment verified",
          body: "Ubwishyu bwawe bwemejwe. Tegereza kwemezwa kwiyandikisha. / Your payment has been verified. Await registration approval.",
        };
      }
      return {
        tone: "info",
        title: "Icyemezo cy'ubwishyu cyatanzwe / Payment proof submitted",
        body: "Turagenzura ubwishyu bwawe. Uzamenyeshwa nyuma y'igenzura. / We are verifying your payment. You will be notified once checked.",
      };
    case "APPROVED":
      return {
        tone: "success",
        title: "Yemejwe! / Approved!",
        body: "Kwiyandikisha kwawe kwemejwe. Reba status kuri iyi paji. / Your registration has been approved.",
      };
    case "REJECTED":
      return {
        tone: "danger",
        title: "Yanzwe / Rejected",
        body:
          registration.rejectionReason ??
          "Iyandikishwa yawe yanzwe. Vugana na RTGroup ubashe kubona amakuru. / Your registration was rejected. Contact RTGroup for details.",
      };
    case "AWAITING_PAYMENT":
    default:
      if (
        registration.payment.rejectionReason &&
        !previousKey.includes(registration.payment.rejectionReason)
      ) {
        return {
          tone: "danger",
          title: "Icyemezo cy'ubwishyu cyanze / Payment proof rejected",
          body: `${registration.payment.rejectionReason} — Ongera wohereze icyemezo gishya. / Submit a new proof.`,
        };
      }
      if (previousStatus !== "AWAITING_PAYMENT") {
        return {
          tone: "warning",
          title: "Itegereje kwishyura / Awaiting payment",
          body: "Ohereza icyemezo cy'ubwishyu kugira ngo iyandikishwa ikomeze. / Submit your payment proof to continue.",
        };
      }
      return null;
  }
}

/**
 * Registrant-facing on-site notifications for `/payment` and `/status`:
 * - consumes the one-shot toast saved when the form redirects after submit;
 * - polls the registration while it is not final (paused while the tab is
 *   hidden) and raises a toast + browser notification when status changes.
 */
export function useRegistrationNotifications({
  registration,
  state,
  refresh,
}: {
  registration: RegistrationSnapshot | null;
  state: RegistrationLoadState;
  refresh: () => Promise<void>;
}) {
  const { toasts, pushToast, dismissToast } = useToastQueue();
  const previousKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const flash = consumeFlashToast();
    if (flash) pushToast(flash);
  }, [pushToast]);

  useEffect(() => {
    if (!registration) return;
    const key = snapshotKey(registration);
    const previousKey = previousKeyRef.current;
    previousKeyRef.current = key;
    // First snapshot for this page/reload: no toast, just remember the state.
    if (previousKey === null || previousKey === key) return;

    const notification = notificationForChange(registration, previousKey);
    if (!notification) return;
    pushToast({
      id: `registration-status-${registration.regNumber}-${registration.status}`,
      ...notification,
    });
    showBrowserNotification(notification.title, notification.body, {
      tag: `hsw-${registration.regNumber}`,
    });
  }, [registration, pushToast]);

  const status = registration?.status;
  useEffect(() => {
    if (state !== "ready" || !status) return;
    if (status === "APPROVED" || status === "REJECTED") return;

    const poll = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(poll, POLL_INTERVAL_MS);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [state, status, refresh]);

  return { toasts, dismissToast };
}
