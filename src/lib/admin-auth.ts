import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { Types } from "mongoose";

import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_HOURS,
} from "./constants";
import { randomToken, sha256Hex } from "./crypto";
import { connectDB } from "./db";
import { shouldUseSecureCookies } from "./draft-cookie";
import { AdminSession, AdminUser } from "./models";

/**
 * Admin session helpers (server only). Raw session tokens are stored in the
 * httpOnly `hsw_admin_session` cookie; only their SHA-256 hash is persisted in
 * `adminsessions`, with a TTL index and an explicit expiry check.
 */

export const ADMIN_SESSION_TTL_SECONDS = ADMIN_SESSION_TTL_HOURS * 60 * 60;
const MIN_SESSION_TOKEN_LENGTH = 16;

export interface AdminSessionContext {
  adminId: string;
  name: string;
  email: string;
  tokenHash: string;
  expiresAt: Date;
}

export function normalizeAdminEmail(email: string): string {
  return email.trim().toLowerCase();
}

function cookieBaseOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: shouldUseSecureCookies(),
    path: "/",
  };
}

export function setAdminSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set(ADMIN_SESSION_COOKIE, token, {
    ...cookieBaseOptions(),
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  });
}

export function clearAdminSessionCookie(response: NextResponse): void {
  response.cookies.set(ADMIN_SESSION_COOKIE, "", {
    ...cookieBaseOptions(),
    maxAge: 0,
  });
}

export async function createAdminSession(
  admin: { _id: Types.ObjectId | string },
  meta: { ip?: string; userAgent?: string } = {},
): Promise<{ token: string; expiresAt: Date; tokenHash: string }> {
  const token = randomToken(32);
  const tokenHash = sha256Hex(token);
  const expiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_SECONDS * 1000);

  await AdminSession.create({
    tokenHash,
    adminId: admin._id,
    expiresAt,
    ...(meta.ip ? { ip: meta.ip.slice(0, 64) } : {}),
    ...(meta.userAgent ? { userAgent: meta.userAgent.slice(0, 400) } : {}),
  });

  return { token, expiresAt, tokenHash };
}

/** Resolve the signed-in admin for the current request, or null. */
export async function getAdminSession(): Promise<AdminSessionContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token || token.length < MIN_SESSION_TOKEN_LENGTH) return null;

  await connectDB();
  const tokenHash = sha256Hex(token);
  const session = await AdminSession.findOne({ tokenHash }).lean();
  if (!session) return null;

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await AdminSession.deleteOne({ _id: session._id });
    return null;
  }

  const admin = await AdminUser.findById(session.adminId).lean();
  if (!admin || !admin.isActive) {
    await AdminSession.deleteOne({ _id: session._id });
    return null;
  }

  return {
    adminId: String(admin._id),
    name: admin.name,
    email: admin.email,
    tokenHash,
    expiresAt: new Date(session.expiresAt),
  };
}

export async function deleteAdminSessionByTokenHash(tokenHash: string): Promise<void> {
  await AdminSession.deleteOne({ tokenHash });
}

/** Remove expired sessions for an admin (best-effort cleanup on login). */
export async function deleteExpiredAdminSessions(
  adminId: Types.ObjectId | string,
): Promise<void> {
  try {
    await AdminSession.deleteMany({
      adminId,
      expiresAt: { $lte: new Date() },
    });
  } catch {
    // Cleanup is optional.
  }
}
