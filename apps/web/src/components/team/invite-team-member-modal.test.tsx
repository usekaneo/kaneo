import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import type { PropsWithChildren } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import useInviteWorkspaceUser from "@/hooks/mutations/workspace-user/use-invite-workspace-user";
import { toast } from "@/lib/toast";
import queryClient from "@/query-client";
import InviteTeamMemberModal from "./invite-team-member-modal";

const { inviteMember, copyToClipboard } = vi.hoisted(() => ({
  inviteMember: vi.fn(),
  copyToClipboard: vi.fn(),
}));
vi.mock("@/lib/copy-to-clipboard", () => ({ copyToClipboard }));
vi.mock("@/lib/auth-client", () => ({
  authClient: { organization: { inviteMember } },
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    workspace: { id: "workspace" },
    canInviteUsers: () => true,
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
const myAccess = vi.fn();
vi.mock("@/hooks/queries/workspace-users/use-get-my-project-access", () => ({
  default: () => myAccess(),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function wrapper({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

async function fillEmail() {
  fireEvent.change(
    await screen.findByPlaceholderText("team:inviteModal.emailPlaceholder"),
    { target: { value: "member@example.com" } },
  );
}

function submit() {
  fireEvent.click(
    screen.getByRole("button", { name: "team:inviteModal.sendInvitation" }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  myAccess.mockReturnValue({
    isPending: false,
    data: { projectAccess: "all", projectIds: [] },
  });
});

afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe("invitation email delivery errors", () => {
  const queryKey = ["workspace", "full", "workspace"];
  const pending = { id: "invite-1", status: "pending" };

  beforeEach(async () => {
    inviteMember.mockResolvedValue({
      data: null,
      error: { code: "INVITATION_EMAIL_FAILED", message: "Upstream failure" },
    });
    const getWorkspace = vi
      .fn()
      .mockResolvedValueOnce({ invitations: [] })
      .mockResolvedValue({ invitations: [pending] });
    await queryClient.fetchQuery({ queryKey, queryFn: getWorkspace });
  });

  it("refreshes the inactive Members cache and keeps a failed invite open", async () => {
    const onClose = vi.fn();
    render(<InviteTeamMemberModal open onClose={onClose} />, { wrapper });
    await fillEmail();
    submit();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "settings:invitationEmailFailed",
      ),
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(inviteMember).toHaveBeenCalledWith({
      organizationId: "workspace",
      email: "member@example.com",
      role: "member",
      resend: undefined,
      projectAccess: "all",
      projectIds: [],
    });
    await waitFor(() =>
      expect(queryClient.getQueryData(queryKey)).toEqual({
        invitations: [pending],
      }),
    );
  });

  it("also refreshes cached invitations after a failed resend", async () => {
    const { result } = renderHook(useInviteWorkspaceUser, { wrapper });
    await act(async () => {
      await expect(
        result.current.mutateAsync({
          workspaceId: "workspace",
          email: "member@example.com",
          role: "member",
          resend: true,
        }),
      ).rejects.toThrow("settings:invitationEmailFailed");
    });
    expect(inviteMember).toHaveBeenCalledWith({
      organizationId: "workspace",
      email: "member@example.com",
      role: "member",
      resend: true,
    });
    await waitFor(() =>
      expect(queryClient.getQueryData(queryKey)).toEqual({
        invitations: [pending],
      }),
    );
  });
});

describe("invitation project access", () => {
  beforeEach(() => {
    inviteMember.mockResolvedValue({ data: { id: "invite-1" }, error: null });
  });

  it("offers the created invitation for manual copy when the clipboard fails", async () => {
    copyToClipboard.mockResolvedValue(false);
    render(<InviteTeamMemberModal open onClose={vi.fn()} />, { wrapper });
    await fillEmail();
    submit();

    const input = await screen.findByRole<HTMLInputElement>("textbox", {
      name: "team:invitations.linkLabel",
    });
    const url = `${window.location.origin}/invitation/accept/invite-1`;
    expect(input).toHaveValue(url);
    fireEvent.click(
      screen.getByRole("button", { name: "team:invitations.copyLink" }),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("team:invitations.copyFailed"),
    );
    expect(copyToClipboard).toHaveBeenCalledWith(url);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(url.length);
  });

  it("blocks sending until the inviter's limited access loads", async () => {
    myAccess.mockReturnValue({ isPending: true });
    const onClose = vi.fn();
    const { rerender } = render(
      <InviteTeamMemberModal open onClose={onClose} />,
      { wrapper },
    );
    await fillEmail();
    const send = screen.getByRole("button", {
      name: "team:inviteModal.sendInvitation",
    });
    expect(send).toBeDisabled();

    myAccess.mockReturnValue({
      isPending: false,
      data: { projectAccess: "selected", projectIds: ["project-a"] },
    });
    rerender(<InviteTeamMemberModal open onClose={onClose} />);
    expect(send).toBeEnabled();
    expect(
      screen.getByRole("radio", { name: /team:projectAccess.allProjects/ }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByRole("radio", {
        name: /team:projectAccess.selectedProjects/,
      }),
    ).toBeChecked();
  });

  it("requires a project before inviting with selected access", async () => {
    render(<InviteTeamMemberModal open onClose={vi.fn()} />, { wrapper });
    await fillEmail();
    fireEvent.click(
      screen.getByRole("radio", {
        name: /team:projectAccess.selectedProjects/,
      }),
    );
    submit();
    expect(
      await screen.findByText("team:projectAccess.selectAtLeastOne"),
    ).toBeVisible();
    expect(inviteMember).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox", { name: "Beta" }));
    submit();
    await waitFor(() =>
      expect(inviteMember).toHaveBeenCalledWith(
        expect.objectContaining({
          projectAccess: "selected",
          projectIds: ["project-b"],
        }),
      ),
    );
  });
});
