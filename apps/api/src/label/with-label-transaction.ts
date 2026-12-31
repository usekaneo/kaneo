import { HTTPException } from "hono/http-exception";
import db from "../database";
import { retryLabelTransaction } from "./retry-label-transaction";

export type LabelTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0];

export function labelConflict() {
  return new HTTPException(409, {
    message: "Labels changed concurrently; retry the request",
  });
}

// Only the database work is retried. Sync and WebSocket events follow commit.
export async function withLabelTransaction<T>(
  work: (tx: LabelTransaction) => Promise<T>,
): Promise<T> {
  try {
    return await retryLabelTransaction(
      () => db.transaction(work),
      labelConflict,
    );
  } catch (error) {
    const cause =
      error instanceof Error && error.cause instanceof Error
        ? error.cause
        : error;
    if (cause instanceof Error && "code" in cause && cause.code === "23505")
      throw new HTTPException(409, {
        message: "A label with that name already exists",
      });
    throw error;
  }
}
