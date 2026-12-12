import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { UNASSIGNED_ASSIGNEE_ID } from "@/lib/task-filters/unassigned-assignee";
import type Task from "@/types/task";
import { QuickAssigneeBar } from "./quick-assignee-bar";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: ({ children }: { children: ReactNode }) => (
    <span className="sr-only">{children}</span>
  ),
}));

afterEach(() => {
  cleanup();
});

const members = [
  { userId: "u1", user: { name: "Alice Smith", image: null } },
  { userId: "u2", user: { name: "Bob Jones", image: null } },
];

const tasks = [
  { id: "t1", userId: "u1" },
  { id: "t2", userId: "u1" },
  { id: "t3", userId: null },
] as Task[];

describe("QuickAssigneeBar", () => {
  it("renders counts and toggles member, unassigned, and group-by buttons", () => {
    const onToggleAssignee = vi.fn();
    const onClearAssignee = vi.fn();
    const onToggleGroupBy = vi.fn();

    render(
      <QuickAssigneeBar
        members={members}
        tasks={tasks}
        selectedAssignees={["u1"]}
        onToggleAssignee={onToggleAssignee}
        onClearAssignee={onClearAssignee}
        groupBy="none"
        onToggleGroupBy={onToggleGroupBy}
      />,
    );

    const aliceBtn = screen.getByRole("button", { name: "Alice Smith (2)" });
    const bobBtn = screen.getByRole("button", { name: "Bob Jones (0)" });
    const unassignedBtn = screen.getByRole("button", {
      name: "tasks:assignee.unassigned (1)",
    });

    expect(aliceBtn.getAttribute("aria-pressed")).toBe("true");
    expect(bobBtn.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(bobBtn);
    expect(onToggleAssignee).toHaveBeenCalledWith("u2");

    fireEvent.click(unassignedBtn);
    expect(onToggleAssignee).toHaveBeenCalledWith(UNASSIGNED_ASSIGNEE_ID);

    fireEvent.click(
      screen.getByRole("button", { name: /tasks:kanban\.allAssignees/ }),
    );
    expect(onClearAssignee).toHaveBeenCalledOnce();

    fireEvent.click(
      screen.getByRole("button", { name: "tasks:kanban.groupByAssignee" }),
    );
    expect(onToggleGroupBy).toHaveBeenCalledOnce();
  });
});
