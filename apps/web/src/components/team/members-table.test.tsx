import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import type {
  WorkspaceUser,
  WorkspaceUserInvitation,
} from "@/types/workspace-user";
import MembersTable from "./members-table";

const m = vi.hoisted(() => ({
  copy: vi.fn(),
  cancel: vi.fn(),
  success: vi.fn(),
  updateAccess: vi.fn(),
  canInvite: true,
  limited: false,
  loaded: true,
}));

vi.mock("@/lib/copy-to-clipboard", () => ({ copyToClipboard: m.copy }));
vi.mock("@/lib/toast", () => ({
  toast: { success: m.success, error: vi.fn() },
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/lib/format", () => ({
  formatDateMedium: () => "Sep 1, 2026",
}));

vi.mock("@/hooks/mutations/workspace-user/use-cancel-invitation", () => ({
  default: () => ({ mutateAsync: m.cancel, isPending: false }),
}));

vi.mock("@/hooks/mutations/workspace-user/use-delete-workspace-user", () => ({
  default: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock(
  "@/hooks/mutations/workspace-user/use-update-workspace-user-role",
  () => ({
    default: () => ({ mutateAsync: vi.fn() }),
  }),
);

vi.mock("@/hooks/queries/workspace/use-workspace-roles", () => ({
  default: () => ({ data: [] }),
}));

vi.mock(
  "@/hooks/mutations/workspace-user/use-update-member-project-access",
  () => ({
    default: () => ({ mutateAsync: m.updateAccess, isPending: false }),
  }),
);

vi.mock(
  "@/hooks/queries/workspace-users/use-get-workspace-project-access",
  () => ({
    default: () => ({
      data: m.loaded
        ? [{ userId: "restricted-user", projectIds: ["project-a"] }]
        : undefined,
    }),
  }),
);

vi.mock("@/hooks/queries/workspace-users/use-get-my-project-access", () => ({
  default: () => ({
    data: m.limited
      ? { projectAccess: "selected", projectIds: ["project-a"] }
      : { projectAccess: "all", projectIds: [] },
  }),
}));

vi.mock("@/hooks/queries/project/use-get-projects", () => ({
  default: () => ({
    data: [
      { id: "project-a", name: "Alpha" },
      { id: "project-b", name: "Beta" },
    ],
    isLoading: false,
  }),
}));

vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canManageTeam: () => true,
    canUpdateMembers: () => true,
    canRemoveMembers: () => true,
    canInviteUsers: () => m.canInvite,
  }),
}));

vi.mock("../providers/auth-provider/hooks/use-auth", () => ({
  default: () => ({ user: { id: "current-user" } }),
}));

beforeEach(() => {
  m.canInvite = true;
  m.limited = false;
  m.loaded = true;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const pendingInvitation = {
  id: "invite-1",
  email: "invitee@example.com",
  role: "member",
  status: "pending",
  expiresAt: "2026-09-01T00:00:00.000Z",
} as unknown as WorkspaceUserInvitation;

describe("MembersTable pending invitation row menu", () => {
  const menu = { name: "team:membersTable.ariaInvitationActions" };

  function invitationTable() {
    return (
      <MembersTable
        workspaceId="workspace-1"
        invitations={[pendingInvitation]}
        users={[]}
      />
    );
  }

  it("only lets an authorized inviter copy the pending invitation", async () => {
    m.copy.mockResolvedValue(true);
    m.canInvite = false;
    const { rerender } = render(invitationTable());
    expect(screen.queryByRole("button", menu)).toBeNull();

    m.canInvite = true;
    rerender(invitationTable());
    fireEvent.click(screen.getByRole("button", menu));
    fireEvent.click(
      await screen.findByRole("menuitem", {
        name: "team:invitations.copyLink",
      }),
    );

    expect(m.copy).toHaveBeenCalledWith(
      `${window.location.origin}/invitation/accept/invite-1`,
    );
    await waitFor(() => expect(m.success).toHaveBeenCalledOnce());
  });

  it("only cancels the invitation after confirmation", async () => {
    render(invitationTable());
    const cancel = { name: "team:membersTable.cancelInvitation" };
    fireEvent.click(screen.getByRole("button", menu));
    fireEvent.click(await screen.findByRole("menuitem", cancel));

    const dialog = within(await screen.findByRole("alertdialog"));
    expect(m.cancel).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(dialog.getByRole("button", cancel));
    });
    expect(m.cancel).toHaveBeenCalledWith({
      invitationId: "invite-1",
      workspaceId: "workspace-1",
    });
  });
});

function makeMember(userId: string, role: string, name: string) {
  return {
    id: `member-${userId}`,
    userId,
    role,
    createdAt: "2026-09-01T00:00:00.000Z",
    user: { id: userId, name, email: `${userId}@example.com`, image: null },
  } as unknown as WorkspaceUser;
}

describe("MembersTable project access", () => {
  const members = [
    makeMember("owner-user", "owner", "Olive Owner"),
    makeMember("current-user", "admin", "Casey Current"),
    makeMember("restricted-user", "member", "Riley Restricted"),
    makeMember("open-user", "member", "Avery All"),
  ];

  function memberTable() {
    return (
      <MembersTable
        workspaceId="workspace-1"
        invitations={[]}
        users={members}
      />
    );
  }

  const edit = { name: "team:projectAccess.editAria" };

  function editButton(name: RegExp) {
    return within(screen.getByRole("row", { name })).queryByRole(
      "button",
      edit,
    );
  }

  it("protects the owner and current user and waits for access to load", () => {
    m.loaded = false;
    const { rerender } = render(memberTable());
    expect(screen.queryByRole("button", edit)).toBeNull();

    m.loaded = true;
    rerender(memberTable());
    expect(editButton(/Olive Owner/)).toBeNull();
    expect(editButton(/Casey Current/)).toBeNull();
    expect(editButton(/Riley Restricted/)).toBeEnabled();
    expect(editButton(/Avery All/)).toHaveTextContent(
      "team:projectAccess.allProjects",
    );
  });

  it("limits a restricted manager to other restricted members", () => {
    m.limited = true;
    render(memberTable());
    expect(editButton(/Riley Restricted/)).toBeEnabled();
    expect(editButton(/Avery All/)).toBeNull();
  });

  it("rejects an empty selection and saves the corrected projects", async () => {
    render(
      <MembersTable
        workspaceId="workspace-1"
        invitations={[]}
        users={[members[2]]}
      />,
    );

    fireEvent.click(screen.getByRole("button", edit));
    const alpha = await screen.findByRole("checkbox", { name: "Alpha" });
    expect(alpha).toBeChecked();
    const save = screen.getByRole("button", {
      name: "team:projectAccess.save",
    });
    fireEvent.click(alpha);
    fireEvent.click(save);
    expect(
      await screen.findByText("team:projectAccess.selectAtLeastOne"),
    ).toBeVisible();
    expect(m.updateAccess).not.toHaveBeenCalled();

    fireEvent.click(alpha);
    fireEvent.click(screen.getByRole("checkbox", { name: "Beta" }));
    fireEvent.click(save);

    await waitFor(() => expect(m.success).toHaveBeenCalledOnce());
    expect(m.updateAccess).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      userId: "restricted-user",
      projectAccess: "selected",
      projectIds: ["project-a", "project-b"],
    });
  });
});
