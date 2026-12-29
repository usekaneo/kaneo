import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import db from "../../database";
import { verificationTable } from "../../database/schema";

// GitHub gives up on a setup after an hour.
const LIFETIME_MS = 60 * 60 * 1000;

function identifier(state: string) {
  return `github-app-setup:${createHash("sha256").update(state).digest("hex")}`;
}

export async function createSetupRequest(sessionId: string) {
  const state = randomBytes(32).toString("base64url");
  await db.insert(verificationTable).values({
    identifier: identifier(state),
    value: sessionId,
    expiresAt: new Date(Date.now() + LIFETIME_MS),
  });
  return state;
}

/**
 * Each request works once, for the session that started it. Otherwise a link
 * could make an administrator save an App someone else controls.
 */
export async function takeSetupRequest(state: string, sessionId: string) {
  const [request] = await db
    .delete(verificationTable)
    .where(
      and(
        eq(verificationTable.identifier, identifier(state)),
        gt(verificationTable.expiresAt, new Date()),
      ),
    )
    .returning({ sessionId: verificationTable.value });
  return request?.sessionId === sessionId;
}
