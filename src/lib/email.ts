import type { Types } from "mongoose";
import nodemailer from "nodemailer";

import { isDuplicateKeyError } from "./mongo-errors";
import { EmailMessage, type EmailProvider } from "./models";

/**
 * Single email service (Resend HTTP API, SMTP via nodemailer, or mock logging).
 *
 * - Every attempt is logged in `emailmessages` with its status/error/timestamp.
 * - `dedupeKey` prevents duplicate sends on retries.
 * - `sendEmail` never throws: an email problem must never block registration,
 *   payment or admin flows.
 */

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  template: string;
  dedupeKey?: string;
  registrationId?: Types.ObjectId | string;
}

export type SendEmailOutcome =
  | {
      status: "MOCK" | "SENT";
      provider: EmailProvider;
      providerMessageId?: string;
      logId?: string;
    }
  | {
      status: "FAILED";
      provider: EmailProvider;
      error: string;
      logId?: string;
    }
  | {
      status: "SKIPPED";
      provider: EmailProvider;
      reason: "duplicate";
    };

type ProviderResult =
  | { ok: true; messageId?: string }
  | { ok: false; error: string };

type ResolvedEmailConfig =
  | { ok: true; provider: "mock" }
  | {
      ok: true;
      provider: "resend";
      from: string;
      apiKey: string;
      endpoint: string;
    }
  | {
      ok: true;
      provider: "smtp";
      from: string;
      host: string;
      port: number;
      secure: boolean;
      user?: string;
      pass?: string;
    }
  | { ok: false; provider: EmailProvider; error: string };

const RESEND_DEFAULT_ENDPOINT = "https://api.resend.com/emails";
const EMAIL_TIMEOUT_MS = 10_000;

function readEnvValue(name: string): string {
  return (process.env[name] ?? "").trim();
}

function resolveProviderName(): { provider: EmailProvider; invalid?: string } {
  const raw = readEnvValue("EMAIL_PROVIDER").toLowerCase();
  if (raw === "mock" || raw === "resend" || raw === "smtp") {
    return { provider: raw };
  }
  if (raw) {
    return {
      provider: "mock",
      invalid: 'EMAIL_PROVIDER must be "mock", "resend" or "smtp"',
    };
  }
  // Auto-detect when EMAIL_PROVIDER is omitted: use a configured provider,
  // otherwise log in mock mode until credentials are added.
  if (readEnvValue("RESEND_API_KEY")) return { provider: "resend" };
  if (readEnvValue("SMTP_HOST")) return { provider: "smtp" };
  return { provider: "mock" };
}

function resolveEmailConfig(
  provider: EmailProvider,
  invalidReason?: string,
): ResolvedEmailConfig {
  if (invalidReason) return { ok: false, provider, error: invalidReason };
  if (provider === "mock") return { ok: true, provider: "mock" };

  const from = readEnvValue("EMAIL_FROM");
  if (!from) {
    return {
      ok: false,
      provider,
      error: "EMAIL_FROM is required to send email",
    };
  }

  if (provider === "resend") {
    const apiKey = readEnvValue("RESEND_API_KEY");
    if (!apiKey) {
      return {
        ok: false,
        provider,
        error: "RESEND_API_KEY is required when EMAIL_PROVIDER=resend",
      };
    }
    return {
      ok: true,
      provider: "resend",
      from,
      apiKey,
      endpoint: readEnvValue("RESEND_API_URL") || RESEND_DEFAULT_ENDPOINT,
    };
  }

  const host = readEnvValue("SMTP_HOST");
  if (!host) {
    return {
      ok: false,
      provider,
      error: "SMTP_HOST is required when EMAIL_PROVIDER=smtp",
    };
  }
  const portRaw = readEnvValue("SMTP_PORT") || "587";
  const port = Number.parseInt(portRaw, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return {
      ok: false,
      provider,
      error: "SMTP_PORT must be a valid port number",
    };
  }
  const secureRaw = readEnvValue("SMTP_SECURE").toLowerCase();
  let secure = port === 465;
  if (secureRaw) {
    if (["true", "1", "yes"].includes(secureRaw)) secure = true;
    else if (["false", "0", "no"].includes(secureRaw)) secure = false;
    else {
      return {
        ok: false,
        provider,
        error: "SMTP_SECURE must be true or false",
      };
    }
  }
  const user = readEnvValue("SMTP_USER");
  const pass = readEnvValue("SMTP_PASS");
  if ((user && !pass) || (!user && pass)) {
    return {
      ok: false,
      provider,
      error: "SMTP_USER and SMTP_PASS must both be set when using SMTP auth",
    };
  }
  return {
    ok: true,
    provider: "smtp",
    from,
    host,
    port,
    secure,
    ...(user && pass ? { user, pass } : {}),
  };
}

async function sendViaResend(
  input: SendEmailInput,
  config: Extract<ResolvedEmailConfig, { provider: "resend" }>,
): Promise<ProviderResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), EMAIL_TIMEOUT_MS);
  try {
    const response = await fetch(config.endpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.from,
        to: [input.to],
        subject: input.subject,
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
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
        (typeof json?.message === "string" && json.message) ||
        (typeof json?.error === "string" && json.error) ||
        text.slice(0, 200);
      return {
        ok: false,
        error: `Resend HTTP ${response.status}${detail ? `: ${detail}` : ""}`.slice(0, 500),
      };
    }

    const messageId = typeof json?.id === "string" ? json.id : undefined;
    return { ok: true, messageId };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.name === "AbortError"
          ? "Resend request timed out"
          : error.message
        : "Resend request failed";
    return { ok: false, error: message };
  } finally {
    clearTimeout(timeout);
  }
}

async function sendViaSmtp(
  input: SendEmailInput,
  config: Extract<ResolvedEmailConfig, { provider: "smtp" }>,
): Promise<ProviderResult> {
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    ...(config.user && config.pass
      ? { auth: { user: config.user, pass: config.pass } }
      : {}),
    connectionTimeout: EMAIL_TIMEOUT_MS,
    greetingTimeout: EMAIL_TIMEOUT_MS,
    socketTimeout: EMAIL_TIMEOUT_MS * 2,
  });
  try {
    const info: { messageId?: string } = await transporter.sendMail({
      from: config.from,
      to: input.to,
      subject: input.subject,
      text: input.text,
      ...(input.html ? { html: input.html } : {}),
    });
    return {
      ok: true,
      messageId: typeof info.messageId === "string" ? info.messageId : undefined,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "SMTP request failed";
    return { ok: false, error: message.slice(0, 500) };
  } finally {
    try {
      transporter.close();
    } catch {
      // Ignore transport close errors.
    }
  }
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailOutcome> {
  const resolved = resolveProviderName();
  const provider = resolved.provider;
  const to = input.to.trim().toLowerCase();

  // Claim the log row first. The unique partial index on `dedupeKey` makes
  // this the single point that prevents duplicate sends.
  let logId: string | undefined;
  try {
    const log = await EmailMessage.create({
      to,
      subject: input.subject,
      text: input.text,
      html: input.html,
      template: input.template,
      status: "QUEUED",
      provider,
      attempts: 1,
      dedupeKey: input.dedupeKey,
      registrationId: input.registrationId,
    });
    logId = String(log._id);
  } catch (error) {
    if (input.dedupeKey && isDuplicateKeyError(error)) {
      return { status: "SKIPPED", provider, reason: "duplicate" };
    }
    console.error(
      "[email] Could not write email log:",
      error instanceof Error ? error.message : error,
    );
  }

  const config = resolveEmailConfig(provider, resolved.invalid);
  let result: ProviderResult;
  if (!config.ok) {
    result = { ok: false, error: config.error };
  } else if (config.provider === "mock") {
    console.info(
      `[email:mock] to=${to} template=${input.template} status=MOCK subject="${input.subject}" body="${input.text.replace(/\s+/g, " ")}"`,
    );
    result = { ok: true };
  } else if (config.provider === "resend") {
    result = await sendViaResend(input, config);
  } else {
    result = await sendViaSmtp(input, config);
  }

  const status = result.ok ? (provider === "resend" || provider === "smtp" ? "SENT" : "MOCK") : "FAILED";

  if (logId) {
    try {
      await EmailMessage.updateOne(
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
        "[email] Could not update email log:",
        error instanceof Error ? error.message : error,
      );
    }
  }

  if (!result.ok) {
    console.error(
      `[email:${provider}] Failed to send "${input.template}" to ${to}: ${result.error}`,
    );
    return { status: "FAILED", provider, error: result.error, logId };
  }

  return {
    status: provider === "resend" || provider === "smtp" ? "SENT" : "MOCK",
    provider,
    providerMessageId: result.messageId,
    logId,
  };
}
