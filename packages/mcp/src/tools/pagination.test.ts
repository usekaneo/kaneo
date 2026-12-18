import { describe, expect, it } from "vite-plus/test";
import { listTasksResult, summarizeListTasksPayload } from "./pagination.js";

const board = {
  data: {
    id: "p1",
    columns: [
      { slug: "to-do", tasks: [] },
      { slug: "in-progress", tasks: [{ id: "t1", title: "One" }] },
    ],
    archivedTasks: [{ id: "t2", title: "Old" }],
    plannedTasks: [],
  },
  pagination: {
    total: 209,
    page: 1,
    pageSize: 50,
    totalPages: 5,
    relatedPage: 1,
    relatedPageSize: 100,
    relatedTotalPages: 1,
  },
};

describe("summarizeListTasksPayload", () => {
  it("promotes pagination and counts every bucket", () => {
    const { pagination, counts } = summarizeListTasksPayload(board);
    expect(pagination?.totalPages).toBe(5);
    expect(counts.returned).toBe(2);
    expect(counts.byBucket).toEqual({
      "in-progress": 1,
      archivedTasks: 1,
    });
    expect(counts.hasMorePages).toBe(true);
    expect(counts.nextPage).toBe(2);
  });

  it("marks the last page as complete", () => {
    const last = {
      ...board,
      pagination: { ...board.pagination, page: 5 },
    };
    const { counts } = summarizeListTasksPayload(last);
    expect(counts.hasMorePages).toBe(false);
    expect(counts.nextPage).toBeNull();
  });

  it("survives a missing pagination block", () => {
    const { pagination, counts } = summarizeListTasksPayload({
      data: board.data,
    });
    expect(pagination).toBeNull();
    expect(counts.returned).toBe(2);
    // Unknown, not guessed: a missing block must not claim completion
    // (or a nextPage=null continuation) either way.
    expect(counts.hasMorePages).toBeNull();
    expect(counts.nextPage).toBeNull();
  });

  it("counts a column literally named constructor as a number", () => {
    const payload = {
      data: {
        columns: [
          { slug: "constructor", tasks: [{ id: "t9", title: "Nine" }] },
        ],
        archivedTasks: [],
        plannedTasks: [],
      },
      pagination: board.pagination,
    };
    const { counts } = summarizeListTasksPayload(payload);
    expect(counts.byBucket.constructor).toBe(1);
    expect(typeof counts.byBucket.constructor).toBe("number");
  });

  it("missing-pagination hint never interpolates page=null", () => {
    const full = {
      data: {
        columns: [
          {
            slug: "to-do",
            tasks: Array.from({ length: 50 }, (_, i) => ({
              id: `t${i}`,
              title: `T${i}`,
            })),
          },
        ],
        archivedTasks: [],
        plannedTasks: [],
      },
    };
    const result = listTasksResult(full);
    const parsed = JSON.parse(result.content[0]!.text) as {
      hasMorePages: boolean | null;
      hint: string;
    };
    expect(parsed.hasMorePages).toBeNull();
    expect(parsed.hint).not.toContain("page=null");
    expect(parsed.hint).toContain("unknown");
  });
});

describe("listTasksResult", () => {
  it("puts totalPages at the top level next to data", () => {
    const result = listTasksResult(board);
    const parsed = JSON.parse(result.content[0]!.text) as {
      totalPages: number | null;
      hasMorePages: boolean;
      nextPage: number | null;
      pagination: { totalPages: number } | null;
      data: { columns: unknown[] };
    };
    // The bug agents hit: r.data.totalPages was undefined/null because
    // pagination is a sibling of data. Top-level totalPages must exist.
    expect(parsed.totalPages).toBe(5);
    expect(parsed.pagination?.totalPages).toBe(5);
    expect(parsed.hasMorePages).toBe(true);
    expect(parsed.nextPage).toBe(2);
    expect(parsed.data.columns).toHaveLength(2);
  });
});
