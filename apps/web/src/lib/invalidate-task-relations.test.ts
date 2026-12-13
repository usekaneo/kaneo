import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vite-plus/test";
import { invalidateTaskRelations } from "./invalidate-task-relations";

describe("invalidateTaskRelations", () => {
  it.each(["parent", "child"])(
    "refreshes inactive relation lists after moving the %s",
    async (taskId) => {
      const client = new QueryClient({
        defaultOptions: { queries: { refetchOnMount: false } },
      });
      const before = [
        {
          sourceTaskId: "parent",
          targetTaskId: "child",
          sourceTask: { projectId: "old", number: 1 },
          targetTask: { projectId: "old", number: 2 },
        },
      ];
      const after = before.map((relation) => ({
        ...relation,
        [taskId === "parent" ? "sourceTask" : "targetTask"]: {
          projectId: "new",
          number: 3,
        },
      }));
      const fetchRelations = vi.fn().mockResolvedValue(before);
      for (const id of ["parent", "child"]) {
        await client.fetchQuery({
          queryKey: ["task-relations", id],
          queryFn: fetchRelations,
        });
      }
      fetchRelations.mockResolvedValue(after);

      await invalidateTaskRelations(client, taskId);

      for (const id of ["parent", "child"]) {
        expect(client.getQueryData(["task-relations", id])).toEqual(after);
      }
      expect(fetchRelations).toHaveBeenCalledTimes(4);
      client.clear();
    },
  );

  it("refreshes the moved task's empty list but leaves unrelated and project queries alone", async () => {
    const client = new QueryClient();
    const own = vi.fn().mockResolvedValue([]);
    await client.fetchQuery({
      queryKey: ["task-relations", "moved"],
      queryFn: own,
    });
    const untouched = [
      ["task-relations", "unrelated"],
      ["task-relations", "project", "project-1"],
      ["tasks", "project-1"],
    ];
    for (const key of untouched) {
      client.setQueryData(key, [
        { sourceTaskId: "other", targetTaskId: "another" },
      ]);
    }

    await invalidateTaskRelations(client, "moved");

    expect(own).toHaveBeenCalledTimes(2);
    for (const key of untouched) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(false);
    }
    client.clear();
  });

  it.each(["initial", "background", "direct"])(
    "refreshes newly returned links from an older %s request exactly once",
    async (kind) => {
      const client = new QueryClient({
        defaultOptions: { queries: { refetchOnMount: false, retry: false } },
      });
      const key = ["task-relations", kind === "direct" ? "child" : "parent"];
      if (kind === "background") client.setQueryData(key, []);
      const stale = [
        {
          sourceTaskId: "parent",
          targetTaskId: "child",
          targetTask: { status: "done" },
        },
      ];
      const fresh = [{ ...stale[0], targetTask: { status: "archived" } }];
      let finish!: () => void;
      const response = new Promise<typeof stale>((resolve) => {
        finish = () => resolve(stale);
      });
      const fetchRelations = vi
        .fn()
        .mockReturnValueOnce(response)
        .mockResolvedValue(fresh);
      const pending = client.fetchQuery({
        queryKey: key,
        queryFn: fetchRelations,
      });
      try {
        const first = invalidateTaskRelations(
          client,
          new Set(["child", "sibling"]),
        );
        const duplicate = invalidateTaskRelations(client, "child");
        expect(fetchRelations).toHaveBeenCalledOnce();
        finish();
        await Promise.all([pending, first, duplicate]);
        await vi.waitFor(() => expect(client.getQueryData(key)).toEqual(fresh));
        expect(fetchRelations).toHaveBeenCalledTimes(2);
      } finally {
        finish();
        client.clear();
      }
    },
  );

  it("does not await or refetch unrelated in-flight lists or project edges", async () => {
    const client = new QueryClient();
    const peer = ["task-relations", "other"];
    const summary = ["task-relations", "project", "p"];
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const load = vi.fn(async (targetTaskId: string) => {
      await pending;
      return [{ sourceTaskId: "other", targetTaskId }];
    });
    const requests = [
      client.fetchQuery({ queryKey: peer, queryFn: () => load("different") }),
      client.fetchQuery({ queryKey: summary, queryFn: () => load("child") }),
    ];
    try {
      await invalidateTaskRelations(client, new Set(["child"]));
      finish();
      await Promise.all(requests);
      expect(load).toHaveBeenCalledTimes(2);
      expect(client.getQueryState(peer)?.isInvalidated).toBe(false);
      expect(client.getQueryState(summary)?.isInvalidated).toBe(false);
    } finally {
      finish();
      client.clear();
    }
  });

  it("ignores an abandoned list when the same key is reused", async () => {
    const client = new QueryClient();
    const key = ["task-relations", "parent"];
    const link = { sourceTaskId: "parent", targetTaskId: "child" };
    let finish!: () => void;
    const pending = client.fetchQuery({
      queryKey: key,
      queryFn: () =>
        new Promise((resolve) => {
          finish = () => resolve([link]);
        }),
    });
    try {
      await invalidateTaskRelations(client, "child");
      client.removeQueries({ queryKey: key });
      const fresh = [{ ...link, targetTask: { status: "archived" } }];
      const load = vi.fn(async () => fresh);
      await client.fetchQuery({ queryKey: key, queryFn: load });
      finish();
      await Promise.allSettled([pending]);
      expect(load).toHaveBeenCalledOnce();
      expect(client.getQueryData(key)).toEqual(fresh);
      expect(client.getQueryState(key)?.isInvalidated).toBe(false);
    } finally {
      finish();
      client.clear();
    }
  });
});
