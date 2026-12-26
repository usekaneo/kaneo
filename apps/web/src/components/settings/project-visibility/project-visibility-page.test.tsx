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
import { ProjectVisibilityPage } from "./project-visibility-page";

const m = vi.hoisted(() => ({
  project: { id: "p1", name: "Website", isPublic: false } as {
    id: string;
    name: string;
    isPublic: boolean;
  },
  canShare: false,
  canUpdate: true,
  update: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ projectId: "p1" }),
}));
vi.mock("@/components/page-title", () => ({ default: () => null }));
vi.mock("@/hooks/queries/project/use-get-project", () => ({
  default: () => ({ data: m.project }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    workspace: { id: "w1", name: "Studio" },
    canShareProjects: () => m.canShare,
    canUpdateProjects: () => m.canUpdate,
  }),
}));
vi.mock("@/hooks/mutations/project/use-update-project", () => ({
  default: () => ({ mutateAsync: m.update }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: m.invalidate }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("ProjectVisibilityPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    m.project = { id: "p1", name: "Website", isPublic: false };
    vi.clearAllMocks();
    m.canShare = false;
    m.canUpdate = true;
  });

  it("hides the link while the project is private", () => {
    render(<ProjectVisibilityPage />);

    expect(
      screen.queryByLabelText("settings:projectVisibility.publicUrl"),
    ).toBeNull();
    expect(screen.queryByText("settings:projectVisibility.on")).toBeNull();
  });

  it("shows the badge and the link while the project is public", () => {
    m.project = { ...m.project, isPublic: true };
    render(<ProjectVisibilityPage />);

    expect(screen.getByText("settings:projectVisibility.on")).toBeTruthy();
    expect(
      screen.getByLabelText("settings:projectVisibility.publicUrl"),
    ).toHaveValue(`${window.location.origin}/public-project/p1`);
  });

  it("requires both sharing and editing access to change visibility", () => {
    m.canShare = true;
    m.canUpdate = false;
    render(<ProjectVisibilityPage />);
    const toggle = screen.getByRole("switch");
    expect(toggle).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(toggle);
    expect(m.update).not.toHaveBeenCalled();
  });

  it("refreshes the project list and details once after a visibility change", async () => {
    m.canShare = true;
    render(<ProjectVisibilityPage />);
    const toggle = screen.getByRole("switch");
    await waitFor(() =>
      expect(toggle).not.toHaveAttribute("aria-disabled", "true"),
    );
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(m.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: "p1", isPublic: true }),
      ),
    );
    expect(m.invalidate).toHaveBeenCalledTimes(1);
    expect(m.invalidate).toHaveBeenCalledWith({ queryKey: ["projects"] });
  });

  it("disables sharing as soon as permissions change", () => {
    m.canShare = true;
    const { rerender } = render(<ProjectVisibilityPage />);
    const toggle = screen.getByRole("switch", {
      name: "settings:projectVisibility.publicAccess",
    });
    expect(toggle).not.toHaveAttribute("aria-disabled", "true");
    m.canShare = false;
    rerender(<ProjectVisibilityPage />);
    expect(toggle).toHaveAttribute("aria-disabled", "true");
  });
});
