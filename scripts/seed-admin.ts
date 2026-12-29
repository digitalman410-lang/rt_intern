/**
 * Seed the first admin account from environment variables:
 *   ADMIN_SEED_NAME, ADMIN_SEED_EMAIL, ADMIN_SEED_PASSWORD
 *
 * Run with: npm run seed:admin
 * Reads `.env.local` (falling back to `.env`), upserts the admin, hashes the
 * password with scrypt and revokes existing sessions when the password changes.
 */
import { config } from "dotenv";
import { z } from "zod";

config({ path: ".env.local" });
config();

const MIN_PASSWORD_LENGTH = 12;

const seedSchema = z.object({
  ADMIN_SEED_NAME: z
    .string({ error: "ADMIN_SEED_NAME is not set" })
    .trim()
    .min(2, "ADMIN_SEED_NAME must be at least 2 characters")
    .max(120, "ADMIN_SEED_NAME must be at most 120 characters")
    .default("RTGroup Admin"),
  ADMIN_SEED_EMAIL: z
    .string({ error: "ADMIN_SEED_EMAIL is not set" })
    .trim()
    .toLowerCase()
    .min(1, "ADMIN_SEED_EMAIL is not set")
    .pipe(z.email("ADMIN_SEED_EMAIL must be a valid email address")),
  ADMIN_SEED_PASSWORD: z
    .string({ error: "ADMIN_SEED_PASSWORD is not set" })
    .min(
      MIN_PASSWORD_LENGTH,
      `ADMIN_SEED_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters`,
    )
    .max(200, "ADMIN_SEED_PASSWORD must be at most 200 characters"),
});

async function main(): Promise<void> {
  const parsed = seedSchema.safeParse({
    ADMIN_SEED_NAME: process.env.ADMIN_SEED_NAME,
    ADMIN_SEED_EMAIL: process.env.ADMIN_SEED_EMAIL,
    ADMIN_SEED_PASSWORD: process.env.ADMIN_SEED_PASSWORD,
  });

  if (!parsed.success) {
    const problems = Array.from(new Set(parsed.error.issues.map((issue) => issue.message)));
    console.error("Could not seed admin — check your environment:");
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exitCode = 1;
    return;
  }

  const { ADMIN_SEED_NAME: name, ADMIN_SEED_EMAIL: email, ADMIN_SEED_PASSWORD: password } =
    parsed.data;

  const { hashPassword } = await import("../src/lib/crypto");
  const { connectDB, disconnectDB } = await import("../src/lib/db");
  const { AdminSession, AdminUser, AuditLog } = await import("../src/lib/models");

  try {
    await connectDB();
    const passwordHash = await hashPassword(password);
    const existing = await AdminUser.findOne({ email });

    if (existing) {
      existing.name = name;
      existing.passwordHash = passwordHash;
      existing.isActive = true;
      await existing.save();
      await AdminSession.deleteMany({ adminId: existing._id });
      await AuditLog.create({
        actorName: "Seed script",
        actorEmail: "system",
        action: "admin_seeded",
        entityType: "system",
        entityId: String(existing._id),
        summary: `Admin account updated by seed script (${email})`,
      });
      console.info(`Admin updated: ${email} (${name}). Existing sessions revoked.`);
    } else {
      const admin = await AdminUser.create({
        name,
        email,
        passwordHash,
        isActive: true,
      });
      await AuditLog.create({
        actorName: "Seed script",
        actorEmail: "system",
        action: "admin_seeded",
        entityType: "system",
        entityId: String(admin._id),
        summary: `Admin account created by seed script (${email})`,
      });
      console.info(`Admin created: ${email} (${name}).`);
    }
  } catch (error) {
    console.error(
      "Could not seed admin:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  } finally {
    try {
      await disconnectDB();
    } catch {
      // ignore cleanup errors
    }
  }
}

void main();
