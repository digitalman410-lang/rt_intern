import { NextResponse } from "next/server";

import {
  createAdminSession,
  deleteExpiredAdminSessions,
  normalizeAdminEmail,
  setAdminSessionCookie,
} from "@/lib/admin-auth";
import { adminLoginSchema } from "@/lib/admin-schemas";
import {
  errorResponse,
  getClientIp,
  getUserAgent,
  invalidJsonResponse,
  jsonError,
  NO_STORE_HEADERS,
  readJsonBody,
} from "@/lib/api";
import type { AdminSessionResponse } from "@/lib/api-types";
import { writeAuditLog } from "@/lib/audit";
import {
  ADMIN_LOGIN_ACCOUNT_LIMIT,
  ADMIN_LOGIN_ACCOUNT_WINDOW_MS,
  ADMIN_LOGIN_IP_LIMIT,
  ADMIN_LOGIN_IP_WINDOW_MS,
} from "@/lib/constants";
import { verifyPassword } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { AdminUser } from "@/lib/models";
import { consumeRateLimit } from "@/lib/rate-limit";
import { fieldErrorsFromZod } from "@/lib/schemas";

/**
 * Dummy scrypt hash used to keep sign-in timing similar when the email does
 * not match any admin account.
 */
const DUMMY_PASSWORD_HASH =
  "scrypt$32768$8$1$8F26otP9d4ENhqh2bu622Q==$veSv9NXIOpna4cPl6mvZ+Mye99iNpYA65yHoWXJtDaUpphvT4YAcoUKeTFwYUQlwjoeq3pWUW/JoRsNVNr0OAA==";

/**
 * Admin sign-in (`POST /api/admin/auth/login`).
 * - Validates email + password, verifies the scrypt hash (constant-time).
 * - Rate limited per IP (20 / 15 min) and per account (8 / 15 min).
 * - Creates a server-side session (hashed token in DB) and sets the httpOnly
 *   `hsw_admin_session` cookie (SameSite=Lax, 12 h).
 */
export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    if (!body.ok) return invalidJsonResponse(body);

    const parsed = adminLoginSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonError(400, "INVALID_BODY", {
        fieldErrors: fieldErrorsFromZod(parsed.error),
      });
    }

    const email = normalizeAdminEmail(parsed.data.email);
    const password = parsed.data.password;
    const ip = getClientIp(request);

    const ipLimit = await consumeRateLimit(
      `admin:login:ip:${ip}`,
      ADMIN_LOGIN_IP_LIMIT,
      ADMIN_LOGIN_IP_WINDOW_MS,
    );
    if (!ipLimit.allowed) {
      return jsonError(429, "RATE_LIMITED", {
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const accountLimit = await consumeRateLimit(
      `admin:login:account:${email}`,
      ADMIN_LOGIN_ACCOUNT_LIMIT,
      ADMIN_LOGIN_ACCOUNT_WINDOW_MS,
    );
    if (!accountLimit.allowed) {
      return jsonError(429, "RATE_LIMITED", {
        retryAfterSeconds: accountLimit.retryAfterSeconds,
      });
    }

    await connectDB();
    const admin = await AdminUser.findOne({ email }).select("+passwordHash");

    let valid = false;
    if (admin) {
      const passwordOk = await verifyPassword(password, admin.passwordHash);
      valid = admin.isActive && passwordOk;
    } else {
      await verifyPassword(password, DUMMY_PASSWORD_HASH);
    }

    if (!admin || !valid) {
      await writeAuditLog({
        actor: { name: admin?.name ?? "Unknown", email },
        action: "login_failed",
        entityType: "auth",
        ...(admin ? { entityId: String(admin._id) } : {}),
        summary: admin
          ? `Failed sign-in attempt for ${email}`
          : `Failed sign-in attempt for unknown account ${email}`,
        request,
      });
      return jsonError(401, "INVALID_CREDENTIALS");
    }

    const session = await createAdminSession(admin, {
      ip,
      userAgent: getUserAgent(request),
    });
    await AdminUser.updateOne({ _id: admin._id }, { $set: { lastLoginAt: new Date() } });
    await deleteExpiredAdminSessions(admin._id);

    await writeAuditLog({
      actor: { adminId: String(admin._id), name: admin.name, email: admin.email },
      action: "login",
      entityType: "admin",
      entityId: String(admin._id),
      summary: `${admin.name} signed in`,
      request,
    });

    const response = NextResponse.json(
      { ok: true, admin: { name: admin.name, email: admin.email } } satisfies AdminSessionResponse,
      { headers: NO_STORE_HEADERS },
    );
    setAdminSessionCookie(response, session.token);
    return response;
  } catch (error) {
    return errorResponse(error, "api:admin:login");
  }
}
