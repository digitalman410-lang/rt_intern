import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  errorResponse,
  invalidJsonResponse,
  jsonError,
  NO_STORE_HEADERS,
  readJsonBody,
} from "@/lib/api";
import type { DraftGetResponse, DraftPutResponse } from "@/lib/api-types";
import { DRAFT_COOKIE } from "@/lib/constants";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { clearDraftCookie, setDraftCookie } from "@/lib/draft-cookie";
import {
  compareDraftFreshness,
  draftPhoneChanged,
  isExpired,
  newDraftExpiry,
  normalizeDraftData,
  toSerializedDraft,
} from "@/lib/draft-service";
import { Draft, type DraftDoc } from "@/lib/models";
import { isDuplicateKeyError } from "@/lib/mongo-errors";
import {
  draftSyncSchema,
  fieldErrorsFromZod,
  type DraftSyncInput,
} from "@/lib/schemas";

/**
 * Device draft endpoints. A draft is linked to the device by a random token
 * stored in the httpOnly `hsw_draft` cookie; only its SHA-256 hash is kept in
 * MongoDB. Newest `updatedAt` wins when syncing; ties go to the higher version.
 *
 * - GET    → the draft linked to this device (or null)
 * - PUT    → create/update the draft with the client's snapshot; returns the
 *            winning snapshot (`applied: false, source: "server"` when the
 *            server already holds a newer one)
 * - DELETE → discard the device's draft and clear the cookie ("Start again")
 */

const MIN_TOKEN_LENGTH = 16;

async function applyIncomingDraft(
  tokenHash: string,
  input: DraftSyncInput,
  now: number,
): Promise<{ doc: DraftDoc; applied: boolean }> {
  const data = normalizeDraftData(input.data);
  const updatedAt = new Date(input.updatedAt);
  const expiresAt = newDraftExpiry(now);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const existing = await Draft.findOne({ tokenHashes: tokenHash });

    if (!existing) {
      try {
        const doc = await Draft.create({
          tokenHashes: [tokenHash],
          data,
          currentStep: input.currentStep,
          version: input.version,
          updatedAt,
          expiresAt,
          resume: { attempts: 0, sendsInWindow: 0 },
        });
        return { doc, applied: true };
      } catch (error) {
        // Same device synced concurrently for the first time: the winner
        // created the draft, compare against it on the next pass.
        if (isDuplicateKeyError(error) && attempt === 0) continue;
        throw error;
      }
    }

    if (isExpired(existing.expiresAt, now)) {
      // TTL cleanup lags behind the expiry time; reuse the expired document.
      const doc = await Draft.findOneAndUpdate(
        { _id: existing._id },
        {
          $set: {
            data,
            currentStep: input.currentStep,
            version: input.version,
            updatedAt,
            expiresAt,
          },
          $unset: { "resume.codeHash": "", "resume.codeExpiresAt": "" },
        },
        { returnDocument: "after" },
      );
      if (doc) return { doc, applied: true };
      continue;
    }

    const incomingIsNewer =
      compareDraftFreshness({ updatedAt, version: input.version }, existing) > 0;
    if (!incomingIsNewer) {
      return { doc: existing, applied: false };
    }

    const set: Record<string, unknown> = {
      data,
      currentStep: input.currentStep,
      version: input.version,
      updatedAt,
      expiresAt,
    };
    const unset: Record<string, string> = {};
    if (draftPhoneChanged(existing.data, data)) {
      // A resume code sent for the previous number must not stay usable.
      unset["resume.codeHash"] = "";
      unset["resume.codeExpiresAt"] = "";
      set["resume.attempts"] = 0;
    }

    const update: Record<string, unknown> = { $set: set };
    if (Object.keys(unset).length > 0) update.$unset = unset;

    const doc = await Draft.findOneAndUpdate(
      { _id: existing._id, updatedAt: existing.updatedAt, version: existing.version },
      update,
      { returnDocument: "after" },
    );
    if (doc) return { doc, applied: true };
    // A concurrent write landed first: re-read and compare freshness again.
  }

  throw new Error("Could not save the draft because of concurrent updates");
}

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(DRAFT_COOKIE)?.value;
    if (!token || token.length < MIN_TOKEN_LENGTH) {
      return NextResponse.json(
        { ok: true, draft: null } satisfies DraftGetResponse,
        { headers: NO_STORE_HEADERS },
      );
    }

    await connectDB();
    const doc = await Draft.findOne({ tokenHashes: sha256Hex(token) });
    if (!doc) {
      return NextResponse.json(
        { ok: true, draft: null } satisfies DraftGetResponse,
        { headers: NO_STORE_HEADERS },
      );
    }

    if (isExpired(doc.expiresAt)) {
      await Draft.deleteOne({ _id: doc._id });
      return NextResponse.json(
        { ok: true, draft: null } satisfies DraftGetResponse,
        { headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      { ok: true, draft: toSerializedDraft(doc) } satisfies DraftGetResponse,
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    return errorResponse(error, "api:draft:get");
  }
}

export async function PUT(request: Request) {
  try {
    const body = await readJsonBody(request);
    if (!body.ok) return invalidJsonResponse(body);

    const parsed = draftSyncSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonError(400, "INVALID_DRAFT", {
        fieldErrors: fieldErrorsFromZod(parsed.error),
      });
    }

    await connectDB();

    const cookieStore = await cookies();
    const existingToken = cookieStore.get(DRAFT_COOKIE)?.value;
    const hasToken =
      typeof existingToken === "string" && existingToken.length >= MIN_TOKEN_LENGTH;
    const token = hasToken ? existingToken : randomToken(32);
    const tokenHash = sha256Hex(token);

    const { doc, applied } = await applyIncomingDraft(
      tokenHash,
      parsed.data,
      Date.now(),
    );

    const response = NextResponse.json(
      {
        ok: true,
        draft: toSerializedDraft(doc),
        applied,
        source: applied ? "client" : "server",
      } satisfies DraftPutResponse,
      { headers: NO_STORE_HEADERS },
    );
    // Issue the cookie on first sync and slide its lifetime with the draft.
    if (!hasToken || applied) setDraftCookie(response, token);
    return response;
  } catch (error) {
    return errorResponse(error, "api:draft:put");
  }
}

export async function DELETE() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(DRAFT_COOKIE)?.value;

    if (token) {
      try {
        await connectDB();
        await Draft.deleteOne({ tokenHashes: sha256Hex(token) });
      } catch (error) {
        // Never block clearing local data on a database/setup failure.
        console.error(
          "[draft] Failed to delete server draft:",
          error instanceof Error ? error.message : error,
        );
      }
    }

    const response = NextResponse.json(
      { ok: true },
      { headers: NO_STORE_HEADERS },
    );
    clearDraftCookie(response);
    return response;
  } catch (error) {
    return errorResponse(error, "api:draft:delete");
  }
}
