import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vite-plus/test";
import { refreshParentIndicators } from "./refresh-parent-indicators";
import { getBoardCacheVersion } from "./board-cache-version";

describe("refreshParentIndicators", () => {
  it("removes cached parent titles in the affected workspace and invalidates its boards", async () => {
    const client = new QueryClient();
    const makeBoard = (workspaceId: string) => ({
      workspaceId,
      columns: [
        {
          tasks: [
            {
              id: "child",
              subtaskParents: [
                { id: "private", title: "Private", projectId: "hidden" },
              ],
            },
          ],
        },
      ],
      plannedTasks: [],
      archivedTasks: [],
    });
    client.setQueryData(["tasks", "affected"], makeBoard("workspace"));
    client.setQueryData(["tasks", "other"], makeBoard("other-workspace"));
    const previousVersion = getBoardCacheVersion(client, "affected", "child");
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await refreshParentIndicators(client, "workspace");
    expect(getBoardCacheVersion(client, "affected", "child")).not.toBe(
      previousVersion,
    );
    expect(client.getQueryData(["tasks", "affected"])).toMatchObject({
      columns: [{ tasks: [{ subtaskParents: [] }] }],
    });
    expect(client.getQueryData(["tasks", "other"])).toMatchObject({
      columns: [{ tasks: [{ subtaskParents: [{ title: "Private" }] }] }],
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["tasks", "affected"],
      exact: true,
    });
    expect(invalidate).toHaveBeenCalledTimes(1);
  });
});
