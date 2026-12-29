import { cookies } from "next/headers";
import type { NextResponse } from "next/server";

import {
  EVENT,
  REGISTRATION_COOKIE,
  REGISTRATION_COOKIE_MAX_AGE_SECONDS,
} from "./constants";
import { hmacHex, safeEqual } from "./crypto";
import { shouldUseSecureCookies } from "./draft-cookie";
import { getServerEnv } from "./env";

/**
 * Registration access cookie (server only). Holds a signed value
 * `HSW-2027-0001.<hmac>` so the owner's browser can reopen its registration
 * status, upload payment proof and download the PDF slip. The phone number is
 * never stored in the cookie; another device needs registration number + phone
 * lookup to obtain its own cookie.
 */

const ACCESS_PURPOSE = "reg-access:";
const REG_NUMBER_PATTERN = new RegExp(`^${EVENT.code}-\\d{4,}$`);

export function normalizeRegistrationNumber(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidRegistrationNumber(value: string): boolean {
  return REG_NUMBER_PATTERN.test(normalizeRegistrationNumber(value));
}

function signatureFor(secret: string, regNumber: string): string {
  return hmacHex(secret, `${ACCESS_PURPOSE}${regNumber}`);
}

export function createRegistrationAccessValue(regNumber: string): string {
  const env = getServerEnv();
  const normalized = normalizeRegistrationNumber(regNumber);
  return `${normalized}.${signatureFor(env.SESSION_SECRET, normalized)}`;
}

/** Returns the signed registration number, or null when the token is invalid. */
export function parseRegistrationAccessToken(
  token: string | undefined | null,
): string | null {
  if (!token) return null;
  const separator = token.lastIndexOf(".");
  if (separator <= 0) return null;

  const regNumber = normalizeRegistrationNumber(token.slice(0, separator));
  const signature = token.slice(separator + 1);
  if (!isValidRegistrationNumber(regNumber) || signature.length === 0) return null;

  // Missing env throws EnvSetupError; callers map it to SETUP_REQUIRED.
  const env = getServerEnv();
  const expected = signatureFor(env.SESSION_SECRET, regNumber);
  return safeEqual(signature, expected) ? regNumber : null;
}

function baseOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: shouldUseSecureCookies(),
    path: "/",
  };
}

export function setRegistrationCookie(response: NextResponse, regNumber: string): void {
  response.cookies.set(REGISTRATION_COOKIE, createRegistrationAccessValue(regNumber), {
    ...baseOptions(),
    maxAge: REGISTRATION_COOKIE_MAX_AGE_SECONDS,
  });
}

export function clearRegistrationCookie(response: NextResponse): void {
  response.cookies.set(REGISTRATION_COOKIE, "", {
    ...baseOptions(),
    maxAge: 0,
  });
}

/** Registration number granted by the current request's cookie (or null). */
export async function readRegistrationCookieRegNumber(): Promise<string | null> {
  const cookieStore = await cookies();
  return parseRegistrationAccessToken(cookieStore.get(REGISTRATION_COOKIE)?.value);
}

/** True when the current request's cookie grants access to `regNumber`. */
export async function hasRegistrationAccess(regNumber: string): Promise<boolean> {
  const access = await readRegistrationCookieRegNumber();
  return access !== null && access === normalizeRegistrationNumber(regNumber);
}
