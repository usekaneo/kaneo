import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { textResult } from "../utils/mcp-result.js";

export type BoardPagination = {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  relatedPage: number;
  relatedPageSize: number;
  relatedTotalPages: number;
};

export type BoardTask = {
  id: string;
  title?: string;
  status?: string;
  [key: string]: unknown;
};

export type BoardColumn = {
  id?: string;
  slug?: string;
  name?: string;
  tasks?: BoardTask[];
  [key: string]: unknown;
};

export type BoardPayload = {
  data?: {
    columns?: BoardColumn[];
    archivedTasks?: BoardTask[];
    plannedTasks?: BoardTask[];
    [key: string]: unknown;
  };
  pagination?: BoardPagination;
  [key: string]: unknown;
};

type CountedTask = {
  task: BoardTask;
  bucket: string;
};

function boardBuckets(payload: BoardPayload): CountedTask[] {
  const data = payload.data ?? {};
  const counted: CountedTask[] = [];
  for (const column of data.columns ?? []) {
    const bucket = column.slug ?? column.id ?? column.name ?? "column";
    for (const task of column.tasks ?? []) {
      counted.push({ task, bucket });
    }
  }
  for (const task of data.plannedTasks ?? []) {
    counted.push({ task, bucket: "plannedTasks" });
  }
  for (const task of data.archivedTasks ?? []) {
    counted.push({ task, bucket: "archivedTasks" });
  }
  return counted;
}

export function summarizeListTasksPayload(payload: BoardPayload): {
  pagination: BoardPagination | null;
  counts: {
    returned: number;
    byBucket: Record<string, number>;
    /** null when the payload carried no pagination block (unknown). */
    hasMorePages: boolean | null;
    nextPage: number | null;
  };
} {
  const pagination = payload.pagination ?? null;
  const counted = boardBuckets(payload);
  // Null-prototype map: column slugs are user-controlled (`constructor`
  // is a valid slug), and a plain object would read inherited keys.
  const byBucket: Record<string, number> = Object.create(null);
  for (const { bucket } of counted) {
    byBucket[bucket] = (byBucket[bucket] ?? 0) + 1;
  }
  // Without a pagination block we cannot know whether more pages exist
  // (a full page only hints at it), so report unknown instead of guessing
  // hasMorePages=true with a null nextPage.
  const hasMorePages = pagination
    ? pagination.page < pagination.totalPages
    : null;
  return {
    pagination,
    counts: {
      returned: counted.length,
      byBucket,
      hasMorePages,
      nextPage: pagination && hasMorePages ? pagination.page + 1 : null,
    },
  };
}

export function isBoardPayload(payload: unknown): payload is BoardPayload {
  return (
    typeof payload === "object" &&
    payload !== null &&
    !Array.isArray(payload) &&
    "data" in payload
  );
}

export function listTasksResult(payload: BoardPayload): CallToolResult {
  const { pagination, counts } = summarizeListTasksPayload(payload);
  const summary = {
    pagination,
    totalPages: pagination?.totalPages ?? null,
    hasMorePages: counts.hasMorePages,
    nextPage: counts.nextPage,
    returned: counts.returned,
    byBucket: counts.byBucket,
    hint:
      counts.hasMorePages === true
        ? `More task pages exist: call list_tasks again with page=${counts.nextPage} (totalPages=${pagination?.totalPages}, total=${pagination?.total}). Page order is by position, so early pages can be mostly archived/planned tasks with few column tasks.`
        : counts.hasMorePages === false
          ? "This is the last task page (pagination.totalPages reached)."
          : "This response carried no pagination block, so whether more pages exist is unknown. Call again with the next page number and compare returned counts before concluding the listing is complete.",
    data: payload.data ?? null,
    // Back-compat mirror: scripts that (incorrectly) read pagination from
    // inside `data` now find totalPages there too. The board body is
    // otherwise unchanged.
    ...(payload.data ? { dataTotalPages: pagination?.totalPages ?? null } : {}),
  };
  return textResult(summary);
}
