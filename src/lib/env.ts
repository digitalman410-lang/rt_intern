import { z } from "zod";

/**
 * Server environment configuration. Values are validated lazily (on first use)
 * so the app can build and render static screens without secrets, while any
 * feature that needs a missing variable fails with a clear setup error.
 */

export class EnvSetupError extends Error {
  readonly missing: string[];
  readonly problems: string[];

  constructor(problems: string[], missing: string[] = []) {
    super(`Setup required: ${problems.join(" ")}`);
    this.name = "EnvSetupError";
    this.problems = problems;
    this.missing = missing;
  }
}

export function isEnvSetupError(error: unknown): error is EnvSetupError {
  return error instanceof EnvSetupError;
}

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") return undefined;
  return value;
}

const serverEnvSchema = z
  .object({
    MONGODB_URI: z
      .string({ error: "MONGODB_URI is not set" })
      .trim()
      .min(1, "MONGODB_URI is not set")
      .regex(
        /^mongodb(\+srv)?:\/\/.+/,
        "MONGODB_URI must start with mongodb:// or mongodb+srv://",
      ),
    MONGODB_DB: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(1).default("rtgroup_hsw2027"),
    ),
    SESSION_SECRET: z
      .string({ error: "SESSION_SECRET is not set" })
      .min(32, "SESSION_SECRET must be at least 32 characters"),
    SMS_PROVIDER: z.preprocess(
      emptyToUndefined,
      z.enum(["mock", "pindo"], {
        error: 'SMS_PROVIDER must be "mock" or "pindo"',
      }).default("mock"),
    ),
    PINDO_API_TOKEN: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    PINDO_SENDER_ID: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    // Optional override (testing / internal proxy). Defaults to the official
    // Pindo endpoint in sms.ts; never required for production.
    PINDO_API_URL: z.preprocess(
      emptyToUndefined,
      z
        .url("PINDO_API_URL must be a valid URL")
        .refine(
          (value) => /^https?:\/\//i.test(value),
          "PINDO_API_URL must start with http:// or https://",
        )
        .optional(),
    ),
  })
  .superRefine((env, ctx) => {
    if (env.SMS_PROVIDER === "pindo") {
      if (!env.PINDO_API_TOKEN) {
        ctx.addIssue({
          code: "custom",
          path: ["PINDO_API_TOKEN"],
          message: "PINDO_API_TOKEN is required when SMS_PROVIDER=pindo",
        });
      }
      if (!env.PINDO_SENDER_ID) {
        ctx.addIssue({
          code: "custom",
          path: ["PINDO_SENDER_ID"],
          message: "PINDO_SENDER_ID is required when SMS_PROVIDER=pindo",
        });
      }
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

function readRawServerEnv() {
  return {
    MONGODB_URI: process.env.MONGODB_URI,
    MONGODB_DB: process.env.MONGODB_DB,
    SESSION_SECRET: process.env.SESSION_SECRET,
    SMS_PROVIDER: process.env.SMS_PROVIDER,
    PINDO_API_TOKEN: process.env.PINDO_API_TOKEN,
    PINDO_SENDER_ID: process.env.PINDO_SENDER_ID,
    PINDO_API_URL: process.env.PINDO_API_URL,
  };
}

export interface SetupStatus {
  ok: boolean;
  missing: string[];
  problems: string[];
}

/** Non-throwing setup check — handy for /api/health and setup error panels. */
export function getServerSetupStatus(): SetupStatus {
  const parsed = serverEnvSchema.safeParse(readRawServerEnv());
  if (parsed.success) return { ok: true, missing: [], problems: [] };

  const missing = Array.from(
    new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? ""))),
  ).filter(Boolean);
  const problems = Array.from(new Set(parsed.error.issues.map((issue) => issue.message)));
  return { ok: false, missing, problems };
}

/** Validated server env, or a clear EnvSetupError listing what is missing. */
export function getServerEnv(): ServerEnv {
  const parsed = serverEnvSchema.safeParse(readRawServerEnv());
  if (parsed.success) return parsed.data;

  const missing = Array.from(
    new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? ""))),
  ).filter(Boolean);
  const problems = Array.from(new Set(parsed.error.issues.map((issue) => issue.message)));
  throw new EnvSetupError(problems, missing);
}

/** Setup hint appended to server error pages / API responses. */
export function setupErrorMessage(error: EnvSetupError): string {
  return `${error.message}. Copy .env.example to .env.local, fill in the missing values (${error.missing.join(", ") || "see error"}), then restart the server.`;
}
