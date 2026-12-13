import { HTTPException } from "hono/http-exception";
import db from "../database";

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
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction(work);
    } catch (error) {
      const cause =
        error instanceof Error && error.cause instanceof Error
          ? error.cause
          : error;
      const code =
        cause instanceof Error && "code" in cause ? cause.code : undefined;
      if (code === "23505")
        throw new HTTPException(409, {
          message: "A label with that name already exists",
        });
      if (code !== "40P01" && code !== "40001") throw error;
      if (attempt === 2) throw labelConflict();
    }
  }
}
