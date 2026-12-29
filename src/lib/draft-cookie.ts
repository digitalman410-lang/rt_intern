import type { NextResponse } from "next/server";

import { DRAFT_COOKIE, DRAFT_COOKIE_MAX_AGE_SECONDS } from "./constants";

/**
 * Draft cookie helpers (server only). The cookie holds a random device token;
 * only its SHA-256 hash is stored in MongoDB. httpOnly keeps it away from JS.
 */

/**
 * `Secure` cookies are sent only over HTTPS. Behind a real deployment the
 * public app URL is HTTPS; for local production builds over http://localhost
 * (and plain-HTTP LAN testing) the flag is omitted so the cookie still works.
 */
export function shouldUseSecureCookies(): boolean {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim();
  if (appUrl) return appUrl.startsWith("https://");
  return process.env.NODE_ENV === "production";
}

function baseOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: shouldUseSecureCookies(),
    path: "/",
  };
}

export function setDraftCookie(response: NextResponse, token: string): void {
  response.cookies.set(DRAFT_COOKIE, token, {
    ...baseOptions(),
    maxAge: DRAFT_COOKIE_MAX_AGE_SECONDS,
  });
}

export function clearDraftCookie(response: NextResponse): void {
  response.cookies.set(DRAFT_COOKIE, "", {
    ...baseOptions(),
    maxAge: 0,
  });
}
