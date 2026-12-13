import type { Request } from 'express';
import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';

export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'LOGIN'
  | 'LOCKOUT'
  | 'RESET_PASSWORD'
  | 'CHANGE_PASSWORD'
  | 'EXPORT';

export type AuditEntity =
  | 'booking'
  | 'payment'
  | 'user'
  | 'vehicle_type'
  | 'settings'
  | 'auth'
  | 'report';

interface AuditPayload {
  userId?: number | null;
  actorUsername: string;
  action: AuditAction;
  entity: AuditEntity;
  entityId?: string | number | null;
  oldValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  req?: Request;
}

const REDACTED_KEYS = new Set(['password', 'passwordHash', 'password_hash', 'refreshToken', 'token']);

function sanitizeRecord(data?: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!data) return null;
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (REDACTED_KEYS.has(k)) {
      copy[k] = '[REDACTED]';
    } else {
      copy[k] = v;
    }
  }
  return copy;
}

export function getClientIp(req?: Request): string | null {
  if (!req) return null;
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip ?? null;
}

export async function recordAuditLog(payload: AuditPayload): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      userId: payload.userId ?? null,
      actorUsername: payload.actorUsername,
      action: payload.action,
      entity: payload.entity,
      entityId: payload.entityId != null ? String(payload.entityId) : null,
      oldValue: sanitizeRecord(payload.oldValue),
      newValue: sanitizeRecord(payload.newValue),
      ipAddress: getClientIp(payload.req),
    });
  } catch (err) {
    console.error('Failed to record audit log:', err);
  }
}
