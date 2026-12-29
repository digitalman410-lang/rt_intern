import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";

import { isEnvSetupError, setupErrorMessage } from "./env";

/**
 * Small helpers shared by API route handlers: consistent JSON envelopes,
 * no-store caching, request IP extraction and setup-error mapping.
 */

export const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export function jsonOk<T extends object>(
  body: T,
  init?: { status?: number },
): NextResponse {
  return NextResponse.json(
    { ok: true, ...body },
    { status: init?.status ?? 200, headers: NO_STORE_HEADERS },
  );
}

export function jsonError(
  status: number,
  code: string,
  extra?: Record<string, unknown>,
): NextResponse {
  return NextResponse.json(
    { ok: false, error: code, ...(extra ?? {}) },
    { status, headers: NO_STORE_HEADERS },
  );
}

/**
 * Convert thrown route errors into safe responses:
 * - missing/invalid env → 503 SETUP_REQUIRED with a setup hint
 * - anything else → 500 SERVER_ERROR (details stay in the server log)
 */
export function errorResponse(error: unknown, scope: string): NextResponse {
  // Never swallow Next.js framework interrupts (dynamic bailout from
  // cookies()/headers() during prerender, redirect(), notFound(), …).
  unstable_rethrow(error);

  if (isEnvSetupError(error)) {
    return jsonError(503, "SETUP_REQUIRED", {
      message: setupErrorMessage(error),
      missing: error.missing,
    });
  }
  console.error(
    `[${scope}]`,
    error instanceof Error ? error.message : error,
  );
  return jsonError(500, "SERVER_ERROR");
}

/** Upper bound for JSON request bodies (drafts are the largest legitimate payload). */
export const MAX_JSON_BODY_BYTES = 128 * 1024;

/**
 * After the limit is exceeded, up to this much extra data is read and
 * discarded so the HTTP connection can finish cleanly (avoids TCP resets on
 * modestly oversized requests). Anything larger is cut off immediately.
 */
const MAX_JSON_DRAIN_BYTES = 1024 * 1024;

export type JsonBodyResult =
  | { ok: true; data: unknown }
  | { ok: false; tooLarge?: boolean };

/**
 * Read and parse a JSON request body with a hard size limit. The limit is
 * enforced both from `Content-Length` (fast reject) and while streaming, so a
 * missing/false Content-Length or chunked body cannot bypass it.
 */
export async function readJsonBody(request: Request): Promise<JsonBodyResult> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const declared = Number(declaredLength);
    if (Number.isFinite(declared) && declared > MAX_JSON_BODY_BYTES) {
      return { ok: false, tooLarge: true };
    }
  }

  try {
    if (!request.body) {
      return { ok: true, data: JSON.parse(await request.text()) as unknown };
    }

    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    let tooLarge = false;
    let drained = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (!tooLarge && total > MAX_JSON_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
      }
      if (tooLarge) {
        drained += value.byteLength;
        if (drained > MAX_JSON_DRAIN_BYTES) {
          await reader.cancel().catch(() => {});
          return { ok: false, tooLarge: true };
        }
        continue;
      }
      chunks.push(value);
    }
    if (tooLarge) return { ok: false, tooLarge: true };

    const combined = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const text = new TextDecoder().decode(combined);
    return { ok: true, data: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

/** Standard error response for an unreadable JSON body. */
export function invalidJsonResponse(body: { tooLarge?: boolean }): NextResponse {
  if (body.tooLarge) return jsonError(413, "BODY_TOO_LARGE");
  return jsonError(400, "INVALID_JSON");
}

/** Best-effort client IP (behind a proxy `x-forwarded-for` is set by the platform). */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first) return first.slice(0, 64);
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "unknown";
}

export function getUserAgent(request: Request): string | undefined {
  const ua = request.headers.get("user-agent")?.trim();
  return ua ? ua.slice(0, 400) : undefined;
}
