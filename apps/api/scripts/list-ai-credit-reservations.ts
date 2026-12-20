import { parseArgs } from "node:util";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import db, { getDatabasePool, schema } from "../src/database";

const { values } = parseArgs({
  options: {
    workspace: { type: "string" },
    "missing-generation-id": { type: "boolean" },
    after: { type: "string" },
    limit: { type: "string", default: "100" },
  },
});
const limit = Number(values.limit);
if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500)
  throw new Error("--limit must be an integer between 1 and 500");

// Operator-only audit list. No prompts, attachments, credentials, or user emails.
try {
  const reservations = await db
    .select({
      id: schema.aiReservationTable.id,
      workspaceId: schema.aiReservationTable.workspaceId,
      runId: schema.aiReservationTable.runId,
      model: schema.aiReservationTable.model,
      reservedMicroUsd: schema.aiReservationTable.amount,
      generationId: schema.aiReservationTable.generationId,
      createdAt: schema.aiReservationTable.createdAt,
    })
    .from(schema.aiReservationTable)
    .where(
      and(
        eq(schema.aiReservationTable.status, "held"),
        lt(schema.aiReservationTable.createdAt, new Date(Date.now() - 600000)),
        values.workspace
          ? eq(schema.aiReservationTable.workspaceId, values.workspace)
          : undefined,
        values["missing-generation-id"]
          ? isNull(schema.aiReservationTable.generationId)
          : undefined,
        values.after
          ? gt(schema.aiReservationTable.id, values.after)
          : undefined,
      ),
    )
    // Keyset pages remain stable while earlier reservations settle.
    .orderBy(schema.aiReservationTable.id)
    .limit(limit);
  console.log(
    JSON.stringify(
      reservations.map((row) => ({
        ...row,
        reservedMicroUsd: row.reservedMicroUsd.toString(),
      })),
      null,
      2,
    ),
  );
} finally {
  await getDatabasePool().end();
}
