import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import db from "../database";
import {
  activityTable,
  assetTable,
  commentTable,
  taskTable,
} from "../database/schema";
import {
  deleteOrphanedAssets,
  extractAssetIds,
  runOrphanedAssetCleanup,
} from "./cleanup-assets";

const state = vi.hoisted(() => ({
  rows: new Map<object, unknown[]>(),
  queued: [] as string[][],
  deletedTables: [] as unknown[],
  deleteS3Object: vi.fn(),
}));

vi.mock("./s3", () => ({ deleteS3Object: state.deleteS3Object }));

vi.mock("./cleanup-queue", () => ({
  queueStorageCleanup: async (_tx: unknown, keys: string[]) => {
    state.queued.push(keys);
  },
}));

vi.mock("../database", () => {
  const chain = () => {
    const builder = {
      table: undefined as unknown,
      from(table: unknown) {
        builder.table = table;
        return builder;
      },
      where() {
        return builder;
      },
      limit() {
        return builder;
      },
      for() {
        return builder;
      },
      returning() {
        return builder;
      },
      // The code under test awaits the query builder, so the stand-in has to be
      // thenable as well.
      // eslint-disable-next-line unicorn/no-thenable
      then(
        resolve: (rows: unknown[]) => unknown,
        reject: (e: unknown) => unknown,
      ) {
        return Promise.resolve(
          state.rows.get(builder.table as object) ?? [],
        ).then(resolve, reject);
      },
    };
    return builder;
  };
  const tx = {
    select: () => chain(),
    insert: () => chain(),
    update: () => chain(),
    delete: (table: unknown) => {
      state.deletedTables.push(table);
      return chain();
    },
  };
  return {
    default: {
      ...tx,
      __tx: tx,
      transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    },
  };
});

function content(...assetIds: string[]) {
  return assetIds.map((id) => `![img](/api/asset/${id})`).join("\n");
}

describe("asset cleanup after a content edit", () => {
  beforeEach(() => {
    state.rows = new Map();
    state.queued = [];
    state.deletedTables = [];
    state.deleteS3Object.mockReset();
    state.rows.set(taskTable, [{ description: "no image here" }]);
    state.rows.set(commentTable, []);
    state.rows.set(activityTable, []);
  });

  it("queues the orphaned key instead of deleting the object inline", async () => {
    state.rows.set(assetTable, [{ id: "a1", objectKey: "assets/k1" }]);

    await runOrphanedAssetCleanup(content("a1"), "", { taskId: "task-1" });

    expect(state.queued).toEqual([["assets/k1"]]);
    expect(state.deletedTables).toEqual([assetTable]);
    expect(state.deleteS3Object).not.toHaveBeenCalled();
  });

  it("keeps an asset another comment still points at", async () => {
    state.rows.set(assetTable, [{ id: "a1", objectKey: "assets/k1" }]);
    state.rows.set(commentTable, [{ content: content("a1") }]);

    await runOrphanedAssetCleanup(content("a1"), "", { taskId: "task-1" });

    expect(state.queued).toEqual([]);
    expect(state.deletedTables).toEqual([]);
  });

  it("does nothing when the edit still references the asset", async () => {
    await deleteOrphanedAssets(
      (db as unknown as { __tx: never }).__tx,
      content("a1"),
      content("a1"),
      { taskId: "task-1" },
    );

    expect(state.queued).toEqual([]);
    expect(state.deletedTables).toEqual([]);
  });

  it("skips the cleanup once the task is gone", async () => {
    state.rows.set(taskTable, []);
    state.rows.set(assetTable, [{ id: "a1", objectKey: "assets/k1" }]);

    await runOrphanedAssetCleanup(content("a1"), "", { taskId: "task-1" });

    expect(state.queued).toEqual([]);
  });
});

describe("extractAssetIds", () => {
  it("collects each asset id once", () => {
    expect([
      ...extractAssetIds(`${content("a1")} ${content("a1", "b2")}`),
    ]).toEqual(["a1", "b2"]);
  });
});
