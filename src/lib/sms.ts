import type { Types } from "mongoose";

import { getServerEnv, type ServerEnv } from "./env";
import { isDuplicateKeyError } from "./mongo-errors";
import { SmsMessage, type SmsProvider } from "./models";

/**
 * Single SMS service used for every outgoing message.
 *
 * - Provider adapter: `mock` (development: prints to the server console) or
 *   `pindo` (https://api.pindo.io/v1/sms/ with a bearer token + sender ID).
 * - Every attempt is logged in `smsmessages` with its status/error/timestamp.
 * - `dedupeKey` prevents duplicate sends: the unique log record is created
 *   before sending, so a repeated call with the same key is skipped.
 * - `sendSms` never throws: an SMS problem must never block registration,
 *   payment or admin flows.
 */

export interface SendSmsInput {
  /** Recipient in normalized +2507… format. */
  to: string;
  body: string;
  template: string;
  dedupeKey?: string;
  registrationId?: Types.ObjectId | string;
  draftId?: Types.ObjectId | string;
}

export type SendSmsOutcome =
  | {
      status: "MOCK" | "SENT";
      provider: SmsProvider;
      providerMessageId?: string;
      logId?: string;
    }
  | {
      status: "FAILED";
      provider: SmsProvider;
      error: string;
      logId?: string;
    }
  | {
      status: "SKIPPED";
      provider: SmsProvider;
      reason: "duplicate";
    };

type ProviderResult =
  | { ok: true; messageId?: string }
  | { ok: false; error: string };

const PINDO_DEFAULT_ENDPOINT = "https://api.pindo.io/v1/sms/";
const PINDO_TIMEOUT_MS = 10_000;

function sendViaMock(input: SendSmsInput): ProviderResult {
  // Printed in a single parseable line so developers (and tests) can read the
  // code without an SMS provider configured.
  console.info(
    `[sms:mock] to=${input.to} template=${input.template} status=MOCK body="${input.body}"`,
  );
  return { ok: true };
}

async function sendViaPindo(
  input: SendSmsInput,
  env: ServerEnv,
): Promise<ProviderResult> {
  if (!env.PINDO_API_TOKEN || !env.PINDO_SENDER_ID) {
    return { ok: false, error: "Pindo credentials are not configured" };
  }

  const endpoint = env.PINDO_API_URL ?? PINDO_DEFAULT_ENDPOINT;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PINDO_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${env.PINDO_API_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to: input.to,
        text: input.body,
        sender: env.PINDO_SENDER_ID,
      }),
      signal: controller.signal,
    });

    const text = await response.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = null;
    }

    if (!response.ok) {
      const detail =
        (typeof json?.detail === "string" && json.detail) ||
        (typeof json?.message === "string" && json.message) ||
        text.slice(0, 200);
      return {
        ok: false,
        error: `Pindo HTTP ${response.status}${detail ? `: ${detail}` : ""}`.slice(0, 500),
      };
    }

    const messageId =
      typeof json?.sms_id === "string" ? json.sms_id : undefined;
    return { ok: true, messageId };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.name === "AbortError"
          ? "Pindo request timed out"
          : error.message
        : "Pindo request failed";
    return { ok: false, error: message };
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendSms(input: SendSmsInput): Promise<SendSmsOutcome> {
  let env: ServerEnv;
  try {
    env = getServerEnv();
  } catch (error) {
    // Setup error: nothing can be sent or reliably logged.
    const message = error instanceof Error ? error.message : "SMS is not configured";
    console.error(`[sms] Setup error — message not sent to ${input.to}: ${message}`);
    return { status: "FAILED", provider: "mock", error: message };
  }

  const provider = env.SMS_PROVIDER;

  // Claim the log row first. The unique partial index on `dedupeKey` makes
  // this the single point that prevents duplicate sends.
  let logId: string | undefined;
  try {
    const log = await SmsMessage.create({
      to: input.to,
      body: input.body,
      template: input.template,
      status: "QUEUED",
      provider,
      attempts: 1,
      dedupeKey: input.dedupeKey,
      registrationId: input.registrationId,
      draftId: input.draftId,
    });
    logId = String(log._id);
  } catch (error) {
    if (input.dedupeKey && isDuplicateKeyError(error)) {
      return { status: "SKIPPED", provider, reason: "duplicate" };
    }
    // Logging failed (e.g. database hiccup): still try to send rather than
    // blocking the user's flow.
    console.error(
      "[sms] Could not write SMS log:",
      error instanceof Error ? error.message : error,
    );
  }

  const result =
    provider === "pindo"
      ? await sendViaPindo(input, env)
      : sendViaMock(input);

  const status = result.ok ? (provider === "pindo" ? "SENT" : "MOCK") : "FAILED";

  if (logId) {
    try {
      await SmsMessage.updateOne(
        { _id: logId },
        {
          $set: {
            status,
            providerMessageId: result.ok ? result.messageId : undefined,
            error: result.ok ? undefined : result.error,
            sentAt: result.ok ? new Date() : undefined,
          },
        },
      );
    } catch (error) {
      console.error(
        "[sms] Could not update SMS log:",
        error instanceof Error ? error.message : error,
      );
    }
  }

  if (!result.ok) {
    console.error(
      `[sms:${provider}] Failed to send "${input.template}" to ${input.to}: ${result.error}`,
    );
    return { status: "FAILED", provider, error: result.error, logId };
  }

  return {
    status: provider === "pindo" ? "SENT" : "MOCK",
    provider,
    providerMessageId: result.messageId,
    logId,
  };
}
