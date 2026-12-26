import { describe, expect, it, vi } from "vite-plus/test";
import {
  resolveWorkflowColumnSlug,
  type WorkflowResolutionDb,
} from "../../../../apps/api/src/plugins/sync/resolve-workflow-column";

function createMockDb(
  columns: Array<{ id: string; slug: string }>,
  rule?: { columnId: string } | null,
): WorkflowResolutionDb {
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: vi.fn().mockResolvedValue(columns),
        }),
      }),
    }),
    query: {
      workflowRuleTable: {
        findFirst: vi.fn().mockResolvedValue(rule ?? undefined),
      },
    },
  } as unknown as WorkflowResolutionDb;
}

describe("resolveWorkflowColumnSlug", () => {
  const customColumns = [
    { id: "col-waiting", slug: "waiting" },
    { id: "col-review", slug: "review" },
    { id: "col-done", slug: "done" },
  ];

  it("returns the mapped column slug when a matching workflow rule exists", async () => {
    const mockDb = createMockDb(customColumns, { columnId: "col-done" });

    await expect(
      resolveWorkflowColumnSlug("proj-1", "github", "pr_merged", null, mockDb),
    ).resolves.toBe("done");
  });

  it("returns null when no rule exists and fallbackStatus is null (Don't move)", async () => {
    const mockDb = createMockDb(customColumns);

    await expect(
      resolveWorkflowColumnSlug(
        "proj-1",
        "github",
        "branch_push",
        null,
        mockDb,
      ),
    ).resolves.toBeNull();
    await expect(
      resolveWorkflowColumnSlug("proj-1", "gitlab", "pr_opened", null, mockDb),
    ).resolves.toBeNull();
    await expect(
      resolveWorkflowColumnSlug(
        "proj-1",
        "gitea",
        "issue_closed",
        null,
        mockDb,
      ),
    ).resolves.toBeNull();
  });

  it("returns null when project has no columns and fallbackStatus is null", async () => {
    const mockDb = createMockDb([]);

    await expect(
      resolveWorkflowColumnSlug("proj-1", "github", "pr_merged", null, mockDb),
    ).resolves.toBeNull();
  });

  it("returns matching fallback column or first column when fallbackStatus is a non-null string", async () => {
    const mockDb = createMockDb(customColumns);

    await expect(
      resolveWorkflowColumnSlug(
        "proj-1",
        "github",
        "issue_opened",
        "review",
        mockDb,
      ),
    ).resolves.toBe("review");

    await expect(
      resolveWorkflowColumnSlug(
        "proj-1",
        "github",
        "issue_opened",
        "to-do",
        mockDb,
      ),
    ).resolves.toBe("waiting");
  });

  it.each(["github", "gitlab", "gitea"] as const)(
    "applies a mapped %s rule when there is no fallback",
    async (provider) => {
      const db = createMockDb(customColumns, { columnId: "col-review" });
      await expect(
        resolveWorkflowColumnSlug("proj-1", provider, "pr_opened", null, db),
      ).resolves.toBe("review");
    },
  );
});
