import { getClientIp, getUserAgent } from "./api";
import { AuditLog, type AuditEntityType } from "./models";

/**
 * Append-only admin action log. Every admin mutation (including login/logout
 * and exports) writes one entry; logging failures are printed but never block
 * the admin's action.
 */

export interface AuditActor {
  adminId?: string;
  name: string;
  email: string;
}

export interface WriteAuditInput {
  actor: AuditActor;
  action: string;
  entityType: AuditEntityType;
  entityId?: string;
  summary: string;
  metadata?: Record<string, unknown>;
  request?: Request;
  ip?: string;
  userAgent?: string;
}

export function actorFromSession(session: {
  adminId: string;
  name: string;
  email: string;
}): AuditActor {
  return { adminId: session.adminId, name: session.name, email: session.email };
}

export async function writeAuditLog(input: WriteAuditInput): Promise<void> {
  try {
    const ip = input.ip ?? (input.request ? getClientIp(input.request) : undefined);
    const userAgent =
      input.userAgent ?? (input.request ? getUserAgent(input.request) : undefined);

    await AuditLog.create({
      ...(input.actor.adminId ? { actorId: input.actor.adminId } : {}),
      actorName: input.actor.name,
      actorEmail: input.actor.email,
      action: input.action,
      entityType: input.entityType,
      ...(input.entityId ? { entityId: input.entityId } : {}),
      summary: input.summary,
      ...(input.metadata ? { metadata: input.metadata } : {}),
      ...(ip ? { ip } : {}),
      ...(userAgent ? { userAgent } : {}),
    });
  } catch (error) {
    console.error(
      "[audit] Could not write audit log:",
      error instanceof Error ? error.message : error,
    );
  }
}
