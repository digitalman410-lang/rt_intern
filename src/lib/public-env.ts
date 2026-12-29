/**
 * Public (browser-visible) configuration. NEXT_PUBLIC_* variables must be read
 * as literal `process.env.NEXT_PUBLIC_*` expressions so Next.js can inline them
 * at build time. Never put secrets here.
 */

export const publicEnv = {
  appUrl: (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, ""),
  momoCode: (process.env.NEXT_PUBLIC_MOMO_CODE ?? "").trim(),
  momoName: (process.env.NEXT_PUBLIC_MOMO_NAME ?? "").trim(),
} as const;

export type PublicConfigKey = "appUrl" | "momoCode" | "momoName";

export const PUBLIC_ENV_NAMES: Record<PublicConfigKey, string> = {
  appUrl: "NEXT_PUBLIC_APP_URL",
  momoCode: "NEXT_PUBLIC_MOMO_CODE",
  momoName: "NEXT_PUBLIC_MOMO_NAME",
};

export function getMissingPublicEnv(keys: readonly PublicConfigKey[]): string[] {
  return keys
    .filter((key) => publicEnv[key].length === 0)
    .map((key) => PUBLIC_ENV_NAMES[key]);
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Absolute link builder for SMS messages and redirects. Returns "" if appUrl is unset. */
export function absoluteAppUrl(path: string): string {
  if (!publicEnv.appUrl) return "";
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${publicEnv.appUrl}${normalizedPath}`;
}
