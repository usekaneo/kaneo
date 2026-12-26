import {
  act,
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
  project: { id: "p1", name: "Website", isPublic: false },
  copy: vi.fn(),
  error: vi.fn(),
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
vi.mock("@/lib/copy-to-clipboard", () => ({ copyToClipboard: m.copy }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: m.error } }));

describe("ProjectVisibilityPage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    m.project = { id: "p1", name: "Website", isPublic: false };
    vi.clearAllMocks();
    m.canShare = false;
    m.canUpdate = true;
  });

  it("requires both permissions and stops sharing changes after revocation", () => {
    m.canShare = true;
    m.canUpdate = false;
    const { rerender } = render(<ProjectVisibilityPage />);
    const toggle = screen.getByRole("switch", {
      name: "settings:projectVisibility.publicAccess",
    });
    expect(toggle).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(toggle);
    expect(m.update).not.toHaveBeenCalled();

    m.canUpdate = true;
    rerender(<ProjectVisibilityPage />);
    expect(toggle).not.toHaveAttribute("aria-disabled", "true");
    m.canShare = false;
    rerender(<ProjectVisibilityPage />);
    expect(toggle).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(toggle);
    expect(m.update).not.toHaveBeenCalled();
  });

  it("only exposes the link while public and refreshes projects after each change", async () => {
    m.canShare = true;
    const { rerender } = render(<ProjectVisibilityPage />);
    const toggle = screen.getByRole("switch");
    const publicUrl = () =>
      screen.queryByLabelText("settings:projectVisibility.publicUrl");
    expect(publicUrl()).toBeNull();

    await act(async () => {
      fireEvent.click(toggle);
    });
    expect(m.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: "p1", isPublic: true }),
    );
    expect(m.invalidate).toHaveBeenCalledTimes(1);
    expect(m.invalidate).toHaveBeenCalledWith({ queryKey: ["projects"] });

    m.project = { ...m.project, isPublic: true };
    rerender(<ProjectVisibilityPage />);
    expect(publicUrl()).toHaveValue(
      `${window.location.origin}/public-project/p1`,
    );
    await act(async () => {
      fireEvent.click(toggle);
    });
    expect(m.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "p1", isPublic: false }),
    );
    expect(m.invalidate).toHaveBeenCalledTimes(2);
  });

  it("can retry a failed copy and opens the same project link in a new tab", async () => {
    m.project = { ...m.project, isPublic: true };
    m.copy.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<ProjectVisibilityPage />);

    const url = `${window.location.origin}/public-project/p1`;
    const open = screen.getByRole("link", {
      name: "settings:projectVisibility.openPublicPage",
    });
    expect(open).toHaveAttribute("href", url);
    expect(open).toHaveAttribute("target", "_blank");
    const copy = screen.getByRole("button", {
      name: "settings:projectVisibility.copy",
    });
    fireEvent.click(copy);
    await waitFor(() =>
      expect(m.error).toHaveBeenCalledWith(
        "settings:projectVisibility.copyError",
      ),
    );

    fireEvent.click(copy);
    await screen.findByRole("button", {
      name: "settings:projectVisibility.copied",
    });
    expect(m.copy).toHaveBeenLastCalledWith(url);
    expect(m.error).toHaveBeenCalledTimes(1);
  });
});
