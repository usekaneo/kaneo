import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { api } from "@/lib/api/endpoints";
import { i18n } from "@/lib/i18n";
import { toggleSubtaskCompletion } from "./toggle-subtask-completion";

vi.mock("@/lib/api/endpoints", () => ({
  api: { columns: vi.fn(), updateStatus: vi.fn() },
}));

const child = { id: "child", title: "Child", projectId: "p", status: "review" };
const open = {
  id: "open",
  name: "Review",
  projectId: "p",
  slug: "review",
  isFinal: false,
  position: 0,
};
const final = { ...open, id: "final", isFinal: true, position: 5 };

afterEach(() => {
  vi.clearAllMocks();
});

describe("toggleSubtaskCompletion", () => {
  it.each([true, false])(
    "uses displayed completion=%s and a unique destination in the child's workflow",
    async (isCompleted) => {
      vi.mocked(api.columns).mockResolvedValue([
        { ...open, id: "queue", slug: "queued", position: 1 },
        { ...final, id: "ship", slug: "shipped", position: 4 },
        open,
        final,
      ]);
      await toggleSubtaskCompletion({ ...child, isCompleted });
      expect(api.columns).toHaveBeenCalledWith("p");
      expect(api.updateStatus).toHaveBeenCalledExactlyOnceWith(
        "child",
        isCompleted ? "queued" : "shipped",
      );
    },
  );

  it.each([true, false])(
    "rejects ambiguous and reserved destinations from completion=%s",
    async (isCompleted) => {
      vi.mocked(api.columns).mockResolvedValue([
        open,
        final,
        { ...open, slug: "archived", isFinal: !isCompleted },
        { ...open, slug: "planned", isFinal: !isCompleted },
      ]);
      await expect(
        toggleSubtaskCompletion({ ...child, isCompleted }),
      ).rejects.toThrow(i18n.t("tasks:subtasks.noCompletionColumn"));
      expect(api.updateStatus).not.toHaveBeenCalled();
    },
  );

  it("does not substitute an open column when there is no final column", async () => {
    vi.mocked(api.columns).mockResolvedValue([open]);
    await expect(
      toggleSubtaskCompletion({ ...child, isCompleted: false }),
    ).rejects.toThrow(i18n.t("tasks:subtasks.noCompletionColumn"));
    expect(api.updateStatus).not.toHaveBeenCalled();
  });

  it("never restores archived subtasks", async () => {
    await toggleSubtaskCompletion({ ...child, status: "archived" });
    expect(api.columns).not.toHaveBeenCalled();
    expect(api.updateStatus).not.toHaveBeenCalled();
  });
});
