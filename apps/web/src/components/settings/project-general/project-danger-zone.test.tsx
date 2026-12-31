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
  archiveProject: vi.fn(),
  flushPendingSave: vi.fn(),
  navigate: vi.fn(),
  invalidate: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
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
vi.mock("@/hooks/mutations/project/use-archive-project", () => ({
  default: () => ({ mutateAsync: m.archiveProject, isPending: false }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { success: m.success, error: m.error },
}));

const project = { id: "p1", name: "Website" } as ProjectWithTasks;

const props = {
  project,
  workspaceId: "w1",
  isCurrentProject: true,
  flushPendingSave: m.flushPendingSave,
  canArchive: true,
  canDelete: true,
};

const deleteButton = { name: "settings:projectGeneral.deleteProject" };

const archiveButton = { name: "settings:projectGeneral.archiveProject" };

async function confirmArchive() {
  fireEvent.click(screen.getByRole("button", archiveButton));
  expect(m.archiveProject).not.toHaveBeenCalled();
  fireEvent.click(
    await screen.findByRole("button", {
      name: "settings:projectGeneral.archiveModalConfirm",
    }),
  );
}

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
    m.archiveProject.mockResolvedValue(undefined);
    m.flushPendingSave.mockResolvedValue(true);
    Object.defineProperty(Element.prototype, "getAnimations", {
      configurable: true,
      value: () => [],
    });
  });

  it("requires the current project and confirmation before deleting", async () => {
    const { rerender } = render(
      <ProjectDangerZone {...props} isCurrentProject={false} />,
    );
    expect(screen.getByRole("button", deleteButton)).toBeDisabled();
    expect(screen.getByRole("button", archiveButton)).toBeDisabled();

    rerender(<ProjectDangerZone {...props} />);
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
    render(<ProjectDangerZone {...props} />);

    await confirmDelete();
    await waitFor(() => expect(m.error).toHaveBeenCalledWith("Nope"));
    expect(m.navigate).not.toHaveBeenCalled();
  });

  it("asks before archiving and links to the archive after success", async () => {
    render(<ProjectDangerZone {...props} />);
    await confirmArchive();
    await waitFor(() =>
      expect(m.navigate).toHaveBeenCalledWith({
        to: "/dashboard/workspace/$workspaceId",
        params: { workspaceId: "w1" },
      }),
    );
    expect(m.archiveProject).toHaveBeenCalledWith({
      id: "p1",
      action: "archive",
    });
    m.success.mock.calls[0][1].action.onClick();
    expect(m.navigate).toHaveBeenLastCalledWith({
      to: "/dashboard/workspace/$workspaceId/projects",
      params: { workspaceId: "w1" },
      search: { archived: true },
    });
  });

  it("keeps the project open when pending edits fail to save", async () => {
    m.flushPendingSave.mockResolvedValue(false);
    render(<ProjectDangerZone {...props} canDelete={false} />);
    await confirmArchive();
    await waitFor(() => expect(m.error).toHaveBeenCalled());
    expect(m.archiveProject).not.toHaveBeenCalled();
    expect(m.navigate).not.toHaveBeenCalled();
  });

  it("keeps the settings open if the archive request fails", async () => {
    m.archiveProject.mockRejectedValue(new Error("No access"));
    render(<ProjectDangerZone {...props} />);
    await confirmArchive();
    await waitFor(() => expect(m.error).toHaveBeenCalledWith("No access"));
    expect(m.success).not.toHaveBeenCalled();
    expect(m.navigate).not.toHaveBeenCalled();
  });

  it("does not offer archive to a delete-only user", () => {
    render(<ProjectDangerZone {...props} canArchive={false} />);
    expect(screen.queryByRole("button", archiveButton)).toBeNull();
    expect(screen.getByRole("button", deleteButton)).toBeEnabled();
  });

  it("shows only the actions the user is allowed to run", () => {
    render(<ProjectDangerZone {...props} canDelete={false} />);

    expect(
      screen.getByRole("button", {
        name: "settings:projectGeneral.archiveProject",
      }),
    ).toBeEnabled();
    expect(
      screen.queryByRole("button", {
        name: "settings:projectGeneral.deleteProject",
      }),
    ).toBeNull();
  });
});
