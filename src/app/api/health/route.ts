import { connection } from "next/server";

import { connectDB } from "@/lib/db";
import { getServerSetupStatus, isEnvSetupError, setupErrorMessage } from "@/lib/env";

/**
 * Setup / health probe. Reports whether required environment variables are
 * configured and whether MongoDB is reachable — never returns secrets or URIs.
 */
export async function GET() {
  await connection();

  const setup = getServerSetupStatus();
  if (!setup.ok) {
    return Response.json(
      {
        ok: false,
        database: "not_configured",
        error: "SETUP_REQUIRED",
        message: "Environment setup is incomplete. Copy .env.example to .env.local, fill in the missing values, then restart the server.",
        missing: setup.missing,
        problems: setup.problems,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const mongoose = await connectDB();
    const connected = mongoose.connection.readyState === 1;
    return Response.json(
      {
        ok: connected,
        database: connected ? "connected" : "connecting",
        dbName: mongoose.connection.name,
        time: new Date().toISOString(),
      },
      { status: connected ? 200 : 503, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isEnvSetupError(error)) {
      return Response.json(
        {
          ok: false,
          database: "not_configured",
          error: "SETUP_REQUIRED",
          message: setupErrorMessage(error),
          missing: error.missing,
          problems: error.problems,
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    console.error("[health] MongoDB connection failed:", error instanceof Error ? error.message : error);
    return Response.json(
      {
        ok: false,
        database: "unreachable",
        error: "DB_UNREACHABLE",
        message: "MongoDB is not reachable. Check MONGODB_URI, your Atlas IP access list and the database user's permissions.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
