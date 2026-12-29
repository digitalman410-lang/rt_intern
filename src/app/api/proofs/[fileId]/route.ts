import { Readable } from "node:stream";

import { Types } from "mongoose";
import { NextResponse } from "next/server";

import { getAdminSession } from "@/lib/admin-auth";
import { errorResponse, jsonError } from "@/lib/api";
import { connectDB } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { Registration } from "@/lib/models";
import { openProofDownloadStream, proofFileExists } from "@/lib/proof-storage";
import { readRegistrationCookieRegNumber } from "@/lib/registration-cookie";

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

/**
 * Serve a private payment proof from GridFS bucket `proofs`.
 * Access is limited to the owning browser (signed `hsw_reg` cookie) or a
 * signed-in admin (`hsw_admin_session`). Never publicly cached.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ fileId: string }> },
) {
  try {
    getServerEnv();
    const { fileId } = await params;
    if (!OBJECT_ID_PATTERN.test(fileId)) {
      return jsonError(404, "NOT_FOUND");
    }
    const objectId = new Types.ObjectId(fileId);

    await connectDB();
    const reg = await Registration.findOne({ "payment.proof.fileId": objectId })
      .select("regNumber payment.proof")
      .lean();
    const proof = reg?.payment?.proof;
    if (!reg || !proof) return jsonError(404, "NOT_FOUND");

    const access = await readRegistrationCookieRegNumber();
    if (access !== reg.regNumber) {
      const adminSession = await getAdminSession();
      if (!adminSession) {
        return jsonError(401, "UNAUTHORIZED");
      }
    }

    if (!(await proofFileExists(objectId))) {
      return jsonError(404, "NOT_FOUND");
    }

    const nodeStream = await openProofDownloadStream(objectId);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    const url = new URL(request.url);
    const disposition = url.searchParams.get("download") === "1" ? "attachment" : "inline";
    const safeFilename = proof.filename.replace(/["\\\r\n]/g, "_");

    return new NextResponse(webStream, {
      status: 200,
      headers: {
        "Content-Type": proof.contentType,
        "Content-Length": String(proof.size),
        "Content-Disposition": `${disposition}; filename="${safeFilename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error, "api:proofs:get");
  }
}
