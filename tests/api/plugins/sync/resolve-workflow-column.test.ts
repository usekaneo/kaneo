import { describe, expect, it } from "vite-plus/test";
import {
  resolveWorkflowColumnSlug,
  type WorkflowResolutionDb,
} from "../../../../apps/api/src/plugins/sync/resolve-workflow-column";

describe("resolveWorkflowColumnSlug", () => {
  it("returns matching fallback column or first column when fallbackStatus is a non-null string", async () => {
    const mockDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: async () => [
              { id: "col-waiting", slug: "waiting" },
              { id: "col-review", slug: "review" },
            ],
          }),
        }),
      }),
      query: { workflowRuleTable: { findFirst: async () => undefined } },
    } as unknown as WorkflowResolutionDb;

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
});
