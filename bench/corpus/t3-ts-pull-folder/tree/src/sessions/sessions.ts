// Sign-in sessions: a random token per session, checked in constant time.

import { randomBytes, timingSafeEqual } from "node:crypto";
import { addDays, systemClock, type Clock } from "../clock.ts";
import type { Database } from "../db/database.ts";
import { getUser } from "../users/repository.ts";
import { UserError } from "../users/errors.ts";

const TABLE = "sessions";

export interface Session {
  id: number;
  userId: number;
  token: string;
  expiresAt: string;
}

export function startSession(db: Database, userId: number, days: number, clock: Clock = systemClock): Session {
  const user = getUser(db, userId);
  if (!user) throw new UserError("not-found", `no user ${userId}`);
  if (user.disabledAt) throw new UserError("not-found", `user ${userId} is disabled`);
  const now = clock.now();
  const token = randomBytes(24).toString("base64url");
  const row = db.insert(TABLE, {
    user_id: userId,
    token,
    created_at: now.toISOString(),
    expires_at: addDays(now, days),
  });
  return { id: row.id as number, userId, token, expiresAt: row.expires_at as string };
}

/** The session's user id when `token` matches and the session has not expired; else null. */
export function verifySession(db: Database, id: number, token: string, clock: Clock = systemClock): number | null {
  const row = db.findOne(TABLE, { id });
  if (!row) return null;
  const stored = Buffer.from(row.token as string);
  const given = Buffer.from(token);
  if (stored.length !== given.length || !timingSafeEqual(stored, given)) return null;
  if ((row.expires_at as string) <= clock.now().toISOString()) return null;
  return row.user_id as number;
}

export function endSession(db: Database, id: number): boolean {
  return db.delete(TABLE, { id }) > 0;
}
