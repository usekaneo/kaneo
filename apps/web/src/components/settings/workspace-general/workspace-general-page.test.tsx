import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { WorkspaceGeneralPage } from "./workspace-general-page";

const m = vi.hoisted(() => ({
  workspace: {
    id: "w1",
    name: "Studio",
    description: undefined as string | undefined,
    metadata: { description: "Imported description" },
  },
  update: vi.fn(),
  success: vi.fn(),
  isOwner: true,
  canDelete: true,
  members: [] as Array<{
    id: string;
    role: string;
    userId: string;
    user: { name: string; email: string; image: string | null };
  }>,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/components/page-title", () => ({ default: () => null }));
vi.mock("@/components/providers/auth-provider/hooks/use-auth", () => ({
  default: () => ({ user: { id: "u1" } }),
}));
vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({ data: m.workspace }),
}));
vi.mock("@/hooks/queries/workspace/use-get-full-workspace", () => ({
  default: () => ({ data: { members: m.members } }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canManageWorkspace: () => true,
    canDeleteWorkspace: () => m.canDelete,
    isOwner: m.isOwner,
  }),
}));
vi.mock("@/hooks/mutations/workspace/use-update-workspace", () => ({
  default: () => ({ mutateAsync: m.update }),
}));
vi.mock("@/hooks/mutations/workspace/use-delete-workspace", () => ({
  default: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/mutations/workspace/use-transfer-workspace-ownership", () => ({
  default: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { success: m.success, error: vi.fn() },
}));

const owner = {
  id: "m1",
  role: "owner",
  userId: "u1",
  user: { name: "Owner Person", email: "owner@example.com", image: null },
};

describe("WorkspaceGeneralPage", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    m.workspace.description = undefined;
    m.isOwner = true;
    m.canDelete = true;
    m.members = [owner];
  });

  it("shows the owner and the invite hint when nobody else can take over", () => {
    render(<WorkspaceGeneralPage />);

    expect(screen.getByText("Owner Person")).toBeTruthy();
    expect(
      screen.getByText(
        "settings:workspaceGeneral.transferOwnership.noEligibleMembers",
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "settings:workspaceGeneral.transferOwnership.button",
      }),
    ).toBeDisabled();
  });

  it("hides ownership and the danger zone from people without access", () => {
    m.isOwner = false;
    m.canDelete = false;
    render(<WorkspaceGeneralPage />);

    expect(
      screen.queryByText("settings:workspaceGeneral.ownershipTitle"),
    ).toBeNull();
    expect(
      screen.queryByText("settings:workspaceGeneral.dangerZone"),
    ).toBeNull();
  });

  it("keeps a cleared description from falling back to legacy metadata", () => {
    const { rerender } = render(<WorkspaceGeneralPage />);
    const description = screen.getByLabelText(
      "settings:workspaceGeneral.descriptionLabel",
    );
    expect(description).toHaveValue("Imported description");

    m.workspace.description = "";
    rerender(<WorkspaceGeneralPage />);
    expect(description).toHaveValue("");
  });

  it("silently saves only the trimmed name when the description is unchanged", async () => {
    vi.useFakeTimers();
    render(<WorkspaceGeneralPage />);

    fireEvent.change(
      screen.getByLabelText("settings:workspaceGeneral.nameLabel"),
      { target: { value: "  Studio North " } },
    );
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(m.update).toHaveBeenCalledWith({
      workspaceId: "w1",
      name: "Studio North",
    });
    expect(m.success).not.toHaveBeenCalled();
  });
});
