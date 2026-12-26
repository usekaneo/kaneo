import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { ProjectDangerZone } from "./project-danger-zone";

const m = vi.hoisted(() => ({
  deleteProject: vi.fn(),
  navigate: vi.fn(),
  invalidate: vi.fn(),
  error: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => m.navigate,
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: m.invalidate }),
}));
vi.mock("@/hooks/mutations/project/use-delete-project", () => ({
  default: () => ({ mutateAsync: m.deleteProject, isPending: false }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: m.error },
}));

const project = { id: "p1", name: "Website" } as ProjectWithTasks;

const deleteButton = { name: "settings:projectGeneral.deleteProject" };

async function confirmDelete() {
  fireEvent.click(screen.getByRole("button", deleteButton));
  expect(m.deleteProject).not.toHaveBeenCalled();
  fireEvent.click(
    await screen.findByRole("button", {
      name: "settings:projectGeneral.deleteModalConfirm",
    }),
  );
}

describe("ProjectDangerZone", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    m.deleteProject.mockResolvedValue(undefined);
    Object.defineProperty(Element.prototype, "getAnimations", {
      configurable: true,
      value: () => [],
    });
  });

  it("requires the current project and confirmation before deleting", async () => {
    const { rerender } = render(
      <ProjectDangerZone
        project={project}
        isCurrentProject={false}
        workspaceId="w1"
      />,
    );
    expect(screen.getByRole("button", deleteButton)).toBeDisabled();

    rerender(
      <ProjectDangerZone project={project} isCurrentProject workspaceId="w1" />,
    );
    await confirmDelete();
    await waitFor(() =>
      expect(m.navigate).toHaveBeenCalledWith({
        to: "/dashboard/workspace/$workspaceId",
        params: { workspaceId: "w1" },
      }),
    );
    expect(m.deleteProject).toHaveBeenCalledWith({ id: "p1" });
    expect(m.invalidate).toHaveBeenCalledWith({ queryKey: ["projects"] });
  });

  it("shows the error and does not navigate when deleting fails", async () => {
    m.deleteProject.mockRejectedValue(new Error("Nope"));
    render(
      <ProjectDangerZone project={project} isCurrentProject workspaceId="w1" />,
    );

    await confirmDelete();
    await waitFor(() => expect(m.error).toHaveBeenCalledWith("Nope"));
    expect(m.navigate).not.toHaveBeenCalled();
  });
});
