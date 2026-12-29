import { NextResponse } from "next/server";

import { requireAdminSession } from "@/lib/admin-route";
import {
  buildRegistrationsCsv,
  buildRegistrationsXlsx,
  exportFilename,
  findAdminExportDocs,
  parseAdminListQuery,
} from "@/lib/admin-service";
import { errorResponse, jsonError } from "@/lib/api";
import { actorFromSession, writeAuditLog } from "@/lib/audit";
import { ADMIN_EXPORT_MAX_ROWS } from "@/lib/constants";

/**
 * Export filtered registrations as Excel (.xlsx) or CSV
 * (`GET /api/admin/export?format=xlsx|csv&q=&status=&payment=&department=&sort=`).
 * All text cells are protected against spreadsheet formula injection.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) return auth.response;

    const url = new URL(request.url);
    const format = (url.searchParams.get("format") ?? "csv").trim().toLowerCase();
    if (format !== "csv" && format !== "xlsx") {
      return jsonError(400, "INVALID_FORMAT");
    }

    const query = parseAdminListQuery(url.searchParams);
    const docs = await findAdminExportDocs(query, ADMIN_EXPORT_MAX_ROWS);

    let body: Buffer | string;
    let contentType: string;
    if (format === "xlsx") {
      body = await buildRegistrationsXlsx(docs);
      contentType =
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    } else {
      body = buildRegistrationsCsv(docs);
      contentType = "text/csv; charset=utf-8";
    }

    const filename = exportFilename(format);
    const byteLength =
      typeof body === "string" ? Buffer.byteLength(body, "utf8") : body.byteLength;

    await writeAuditLog({
      actor: actorFromSession(auth.session),
      action: "export",
      entityType: "system",
      summary: `Exported ${docs.length} registrations as ${format.toUpperCase()}`,
      metadata: {
        format,
        rowCount: docs.length,
        filters: {
          q: query.q || null,
          status: query.status ?? null,
          payment: query.payment ?? null,
          department: query.department ?? null,
          sort: query.sort,
        },
      },
      request,
    });

    const responseBody: BodyInit =
      typeof body === "string" ? body : new Uint8Array(body);

    return new NextResponse(responseBody, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(byteLength),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error, "api:admin:export");
  }
}
