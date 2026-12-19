import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { TaskParentIndicators } from "./task-parent-indicators";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, options: { title: string }) => `Parent: ${options.title}`,
  }),
}));
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children, ...props }: React.ComponentProps<"button">) => (
    <button {...props}>{children}</button>
  ),
  TooltipPopup: () => null,
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("opens the selected parent in its own project without opening the card", () => {
  const openCard = vi.fn();
  document.body.addEventListener("click", openCard);
  render(
    <TaskParentIndicators
      workspaceId="workspace"
      parents={[{ id: "parent", title: "Plan", projectId: "other-project" }]}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Parent: Plan" }));
  document.body.removeEventListener("click", openCard);
  expect(openCard).not.toHaveBeenCalled();
  expect(navigate).toHaveBeenCalledWith({
    to: "/dashboard/workspace/$workspaceId/project/$projectId/task/$taskId",
    params: {
      workspaceId: "workspace",
      projectId: "other-project",
      taskId: "parent",
    },
  });
});
