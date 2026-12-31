import { describe, expect, it } from "vite-plus/test";
import {
  summarizeImportCounts,
  sumImportCounts,
} from "@/components/import/summarize-import-counts";

const counts = {
  columns: 7,
  tasks: 412,
  labels: 0,
  comments: 1032,
  assignees: 30,
  relations: 4,
};

describe("summarizeImportCounts", () => {
  it("lists tasks, columns, labels and comments and omits zeros", () => {
    expect(summarizeImportCounts(counts)).toEqual([
      { key: "tasks", count: 412 },
      { key: "columns", count: 7 },
      { key: "comments", count: 1032 },
    ]);
  });
});

describe("sumImportCounts", () => {
  it("adds up completed projects only", () => {
    expect(
      sumImportCounts([
        { status: "completed", counts },
        { status: "completed", counts: { ...counts, tasks: 86, labels: 6 } },
        { status: "failed", counts: { ...counts, tasks: 1000 } },
        { status: "running", counts: { ...counts, tasks: 5 } },
      ]),
    ).toEqual({
      columns: 14,
      tasks: 498,
      labels: 6,
      comments: 2064,
      assignees: 60,
      relations: 8,
    });
  });
});
