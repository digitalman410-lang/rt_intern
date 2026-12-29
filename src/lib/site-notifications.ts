/**
 * Client-side on-site notification helpers: a one-shot flash toast passed
 * between pages (sessionStorage) and optional browser notifications while the
 * site is open. Everything is guarded so private browsing / unsupported
 * browsers never break the registration flow.
 */

export type ToastTone = "info" | "success" | "warning" | "danger";

export interface FlashToast {
  id: string;
  tone?: ToastTone;
  title: string;
  body?: string;
}

const FLASH_KEY = "hsw:flash-toast";

/** Window event fired when an admin notification reveals new server data. */
export const ADMIN_DATA_CHANGED_EVENT = "hsw:admin-data-changed";

export interface AdminDataChangedDetail {
  regNumber?: string;
}

export function setFlashToast(toast: Omit<FlashToast, "id"> & { id?: string }): void {
  if (typeof window === "undefined") return;
  try {
    const value: FlashToast = {
      ...toast,
      id: toast.id ?? `flash-${Date.now()}`,
    };
    window.sessionStorage.setItem(FLASH_KEY, JSON.stringify(value));
  } catch {
    // Storage may be blocked (private mode); the next page still works.
  }
}

export function consumeFlashToast(): FlashToast | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(FLASH_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(FLASH_KEY);
    const parsed = JSON.parse(raw) as Partial<FlashToast> | null;
    if (!parsed || typeof parsed.title !== "string" || typeof parsed.id !== "string") {
      return null;
    }
    return {
      id: parsed.id,
      title: parsed.title,
      ...(parsed.body ? { body: parsed.body } : {}),
      ...(parsed.tone ? { tone: parsed.tone } : {}),
    };
  } catch {
    try {
      window.sessionStorage.removeItem(FLASH_KEY);
    } catch {
      // ignore
    }
    return null;
  }
}

export function notificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function currentNotificationPermission():
  | NotificationPermission
  | "unsupported" {
  if (!notificationsSupported()) return "unsupported";
  return Notification.permission;
}

/**
 * Seen notification IDs persisted across reloads so admin alerts only fire
 * for events that arrive after the dashboard was opened. Guarded against
 * blocked storage and capped to keep the stored list small.
 */
const MAX_SEEN_NOTIFICATION_IDS = 200;

export function loadSeenNotificationIds(storageKey: string): Set<string> {
  const seen = new Set<string>();
  if (typeof window === "undefined") return seen;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return seen;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return seen;
    for (const item of parsed) {
      if (typeof item === "string" && item) seen.add(item);
    }
  } catch {
    // Corrupt or blocked storage: start with an empty seen set.
  }
  return seen;
}

export function saveSeenNotificationIds(
  storageKey: string,
  ids: Set<string>,
): void {
  if (typeof window === "undefined") return;
  try {
    const values = Array.from(ids).slice(-MAX_SEEN_NOTIFICATION_IDS);
    window.localStorage.setItem(storageKey, JSON.stringify(values));
  } catch {
    // Storage unavailable; in-memory tracking still prevents duplicate toasts.
  }
}

/** Shows an OS-level notification when the user has already granted permission. */
export function showBrowserNotification(
  title: string,
  body?: string,
  options?: { icon?: string | null; tag?: string },
): void {
  if (!notificationsSupported() || Notification.permission !== "granted") return;
  try {
    new Notification(title, {
      body,
      ...(options?.icon ? { icon: options.icon } : {}),
      ...(options?.tag ? { tag: options.tag } : {}),
    });
  } catch {
    // Some browsers reject notifications outside a service worker; the in-app
    // toast is always shown as the primary notification.
  }
}
