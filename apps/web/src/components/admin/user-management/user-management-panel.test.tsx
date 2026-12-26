import {
  INSTANCE_PERMISSIONS,
  type InstancePermission,
} from "@kaneo/permissions";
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
import useAdminUsers, {
  type AdminUser,
} from "@/hooks/queries/admin/use-admin-users";
import UserManagementPanel from "./user-management-panel";

vi.mock("@/hooks/queries/admin/use-admin-access", () => ({
  default: () => ({
    permissions: INSTANCE_PERMISSIONS,
    can: (permission: InstancePermission) =>
      INSTANCE_PERMISSIONS.includes(permission),
  }),
}));
vi.mock("@/hooks/queries/admin/use-admin-roles", () => ({
  default: () => ({ data: [] }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
vi.mock("@/components/providers/auth-provider/hooks/use-auth", () => ({
  default: () => ({ user: { id: "current-user" } }),
}));
vi.mock("@/hooks/queries/admin/use-admin-users", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/hooks/queries/admin/use-admin-users")
  >()),
  default: vi.fn(),
}));
const { updateUserMock, toggleStatusMock, deleteUserMock } = vi.hoisted(() => ({
  updateUserMock: vi.fn(),
  toggleStatusMock: vi.fn(),
  deleteUserMock: vi.fn(),
}));
vi.mock("@/hooks/mutations/admin/use-update-admin-user", () => ({
  default: () => ({ mutateAsync: updateUserMock, isPending: false }),
}));
vi.mock("@/hooks/mutations/admin/use-toggle-admin-user-status", () => ({
  default: () => ({ mutateAsync: toggleStatusMock, isPending: false }),
}));
vi.mock("@/hooks/mutations/admin/use-delete-admin-user", () => ({
  default: () => ({ mutateAsync: deleteUserMock, isPending: false }),
}));
const { credentialMocks } = vi.hoisted(() => ({
  credentialMocks: {
    sendPasswordReset: vi.fn(),
    sendVerification: vi.fn(),
    markEmailVerified: vi.fn(),
    createUser: vi.fn(),
  },
}));
vi.mock("@/hooks/mutations/admin/use-send-admin-user-password-reset", () => ({
  default: () => ({
    mutateAsync: credentialMocks.sendPasswordReset,
    isPending: false,
  }),
}));
vi.mock(
  "@/hooks/mutations/admin/use-send-admin-user-verification-email",
  () => ({
    default: () => ({
      mutateAsync: credentialMocks.sendVerification,
      isPending: false,
    }),
  }),
);
vi.mock("@/hooks/mutations/admin/use-mark-admin-user-email-verified", () => ({
  default: () => ({
    mutateAsync: credentialMocks.markEmailVerified,
    isPending: false,
  }),
}));
vi.mock("@/hooks/mutations/admin/use-create-admin-user", () => ({
  default: () => ({
    mutateAsync: credentialMocks.createUser,
    isPending: false,
  }),
}));
vi.mock("@/hooks/mutations/admin/use-set-admin-user-avatar", () => ({
  default: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/mutations/admin/use-remove-admin-user-avatar", () => ({
  default: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
const { configMock } = vi.hoisted(() => ({
  configMock: {
    data: { hasSmtp: true, disableLoginForm: false } as Record<string, unknown>,
  },
}));
vi.mock("@/hooks/queries/config/use-get-config", () => ({
  default: () => configMock,
}));

const useAdminUsersMock = vi.mocked(useAdminUsers);

function user(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id: "user-1",
    name: "Ada Lovelace",
    email: "ada@example.com",
    emailVerified: true,
    isAnonymous: false,
    image: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    role: "user",
    banned: false,
    banReason: null,
    banExpires: null,
    lastActiveAt: null,
    signInMethods: ["credential"],
    ...overrides,
  };
}

function success(total: number, users: AdminUser[] = [user()]) {
  return {
    data: { users, total },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useAdminUsers>;
}

function failure() {
  return {
    data: undefined,
    isLoading: false,
    isFetching: false,
    isError: true,
    error: new Error("x"),
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useAdminUsers>;
}

function lastPageArgument() {
  const call = useAdminUsersMock.mock.calls.at(-1);
  return call?.[1];
}

function goToThirdPage() {
  const next = screen.getByRole("button", { name: "settings:adminUsers.next" });
  fireEvent.click(next);
  fireEvent.click(next);
  expect(lastPageArgument()).toBe(2);
}

function openRowMenu() {
  fireEvent.click(
    screen.getByRole("button", { name: "settings:adminUsers.actions.open" }),
  );
}

function openEditDialog() {
  openRowMenu();
  fireEvent.click(screen.getByText("settings:adminUsers.actions.edit"));
  return screen.getByLabelText("settings:adminUsers.edit.role");
}

async function selectOption(trigger: HTMLElement, name: string) {
  fireEvent.click(trigger, { detail: 1 });
  const option = await screen.findByRole("option", { name });
  fireEvent.pointerDown(option);
  fireEvent.mouseDown(option);
  fireEvent.pointerUp(option);
  fireEvent.mouseUp(option);
  fireEvent.click(option, { detail: 1 });
}

function submitEdit() {
  fireEvent.click(
    screen.getByRole("button", { name: "settings:adminUsers.edit.save" }),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  useAdminUsersMock.mockReset();
  updateUserMock.mockReset();
  updateUserMock.mockResolvedValue(undefined);
  toggleStatusMock.mockReset();
  toggleStatusMock.mockResolvedValue(undefined);
  deleteUserMock.mockReset();
  deleteUserMock.mockResolvedValue(undefined);
  for (const mock of Object.values(credentialMocks)) {
    mock.mockReset();
    mock.mockResolvedValue(undefined);
  }
  configMock.data = { hasSmtp: true, disableLoginForm: false };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("UserManagementPanel", () => {
  it("keeps the page on failure and clamps it after a successful retry", () => {
    useAdminUsersMock.mockReturnValue(success(41));
    const view = render(<UserManagementPanel />);
    goToThirdPage();

    const failed = failure();
    useAdminUsersMock.mockReturnValue(failed);
    view.rerender(<UserManagementPanel />);
    expect(lastPageArgument()).toBe(2);
    fireEvent.click(
      screen.getByRole("button", { name: "settings:adminUsers.retry" }),
    );
    expect(failed.refetch).toHaveBeenCalledOnce();

    useAdminUsersMock.mockReturnValue(success(20));
    view.rerender(<UserManagementPanel />);
    expect(lastPageArgument()).toBe(0);
  });

  it("shows sign-in methods and preserves an admin’s other roles on save", async () => {
    vi.useRealTimers();
    configMock.data.customOAuthName = "Acme ID";
    useAdminUsersMock.mockReturnValue(
      success(1, [
        user({ role: "user,admin", signInMethods: ["custom", "magic-link"] }),
      ]),
    );
    render(<UserManagementPanel />);

    expect(
      screen.getAllByText("settings:adminUsers.roles.admin").length,
    ).toBeGreaterThan(0);
    const trigger = openEditDialog();
    expect(trigger).toHaveTextContent("settings:adminUsers.roles.admin");
    expect(screen.getByText(/Acme ID.*magic-link/)).toBeTruthy();
    submitEdit();

    await waitFor(() => expect(updateUserMock).toHaveBeenCalledTimes(1));
    expect(updateUserMock).toHaveBeenCalledWith({
      userId: "user-1",
      name: "Ada Lovelace",
      email: "ada@example.com",
    });
    expect(updateUserMock.mock.calls[0]?.[0]).not.toHaveProperty("role");
  });

  it("gives a demoted multi-role admin the chosen role", async () => {
    vi.useRealTimers();
    useAdminUsersMock.mockReturnValue(
      success(1, [user({ role: "user,admin" })]),
    );
    render(<UserManagementPanel />);

    const trigger = openEditDialog();
    await selectOption(trigger, "settings:adminUsers.roles.user");
    submitEdit();

    await waitFor(() => expect(updateUserMock).toHaveBeenCalledTimes(1));
    expect(updateUserMock).toHaveBeenCalledWith({
      userId: "user-1",
      name: "Ada Lovelace",
      email: "ada@example.com",
      role: "user",
    });
  });

  it("gives a promoted user the admin role", async () => {
    vi.useRealTimers();
    useAdminUsersMock.mockReturnValue(success(1, [user({ role: null })]));
    render(<UserManagementPanel />);

    const trigger = openEditDialog();
    expect(trigger).toHaveTextContent("settings:adminUsers.roles.user");
    await selectOption(trigger, "settings:adminUsers.roles.admin");
    submitEdit();

    await waitFor(() => expect(updateUserMock).toHaveBeenCalledTimes(1));
    expect(updateUserMock).toHaveBeenCalledWith({
      userId: "user-1",
      name: "Ada Lovelace",
      email: "ada@example.com",
      role: "admin",
    });
  });

  it("submits a debounced search and lets you clear an empty result", () => {
    useAdminUsersMock.mockReturnValue(success(0, []));
    render(<UserManagementPanel />);
    const search = screen.getByRole("searchbox", {
      name: "settings:adminUsers.searchLabel",
    });
    fireEvent.change(search, { target: { value: "nobody" } });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(useAdminUsersMock.mock.calls.at(-1)?.[0]).toBe("nobody");
    expect(
      screen.queryByRole("button", { name: "settings:adminUsers.next" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "settings:adminUsers.clearSearch" }),
    );
    expect(search).toHaveValue("");
    expect(lastPageArgument()).toBe(0);
  });

  it("lets you edit your own account without disabling or deleting it", async () => {
    vi.useRealTimers();
    useAdminUsersMock.mockReturnValue(
      success(1, [user({ id: "current-user" })]),
    );
    render(<UserManagementPanel />);

    openRowMenu();

    expect(
      await screen.findByRole("menuitem", {
        name: "settings:adminUsers.actions.edit",
      }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("menuitem", {
        name: "settings:adminUsers.actions.deactivate",
      }),
    ).toBeNull();
    expect(
      screen.queryByRole("menuitem", { name: "common:actions.delete" }),
    ).toBeNull();
  });

  it("deactivates an account only after confirmation", async () => {
    vi.useRealTimers();
    useAdminUsersMock.mockReturnValue(success(1));
    render(<UserManagementPanel />);

    openRowMenu();
    fireEvent.click(
      await screen.findByRole("menuitem", {
        name: "settings:adminUsers.actions.deactivate",
      }),
    );
    expect(toggleStatusMock).not.toHaveBeenCalled();

    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(
      within(confirm).getByRole("button", {
        name: "settings:adminUsers.confirm.deactivate.action",
      }),
    );

    await waitFor(() =>
      expect(toggleStatusMock).toHaveBeenCalledWith({
        userId: "user-1",
        deactivate: true,
      }),
    );
    expect(deleteUserMock).not.toHaveBeenCalled();
  });

  it("offers reactivation for a deactivated account", async () => {
    vi.useRealTimers();
    useAdminUsersMock.mockReturnValue(success(1, [user({ banned: true })]));
    render(<UserManagementPanel />);

    openRowMenu();
    fireEvent.click(
      await screen.findByRole("menuitem", {
        name: "settings:adminUsers.actions.reactivate",
      }),
    );
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(
      within(confirm).getByRole("button", {
        name: "settings:adminUsers.confirm.reactivate.action",
      }),
    );

    await waitFor(() =>
      expect(toggleStatusMock).toHaveBeenCalledWith({
        userId: "user-1",
        deactivate: false,
      }),
    );
  });

  it("deletes an account only after confirmation", async () => {
    vi.useRealTimers();
    useAdminUsersMock.mockReturnValue(success(1));
    render(<UserManagementPanel />);

    openRowMenu();
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "common:actions.delete" }),
    );
    const confirm = await screen.findByRole("alertdialog");
    expect(deleteUserMock).not.toHaveBeenCalled();
    fireEvent.click(
      within(confirm).getByRole("button", {
        name: "settings:adminUsers.confirm.delete.action",
      }),
    );

    await waitFor(() => expect(deleteUserMock).toHaveBeenCalledWith("user-1"));
    expect(toggleStatusMock).not.toHaveBeenCalled();
  });

  it("sends a password reset link only after confirmation", async () => {
    vi.useRealTimers();
    useAdminUsersMock.mockReturnValue(success(1));
    render(<UserManagementPanel />);

    openRowMenu();
    const reset = await screen.findByRole("menuitem", {
      name: "settings:adminUsers.actions.sendPasswordReset",
    });
    expect(
      screen.queryByRole("menuitem", {
        name: "settings:adminUsers.actions.sendVerification",
      }),
    ).toBeNull();
    expect(
      screen.queryByRole("menuitem", {
        name: "settings:adminUsers.actions.markEmailVerified",
      }),
    ).toBeNull();
    fireEvent.click(reset);
    expect(credentialMocks.sendPasswordReset).not.toHaveBeenCalled();
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(
      within(confirm).getByRole("button", {
        name: "settings:adminUsers.confirm.sendPasswordReset.action",
      }),
    );

    await waitFor(() =>
      expect(credentialMocks.sendPasswordReset).toHaveBeenCalledWith(
        expect.objectContaining({ id: "user-1", email: "ada@example.com" }),
      ),
    );
  });

  it("hides reset links when password sign-in is off", async () => {
    vi.useRealTimers();
    configMock.data = { hasSmtp: true, disableLoginForm: true };
    useAdminUsersMock.mockReturnValue(success(1));
    render(<UserManagementPanel />);

    openRowMenu();
    await screen.findByRole("menuitem", {
      name: "settings:adminUsers.actions.edit",
    });
    expect(
      screen.queryByRole("menuitem", {
        name: "settings:adminUsers.actions.sendPasswordReset",
      }),
    ).toBeNull();
  });

  it("offers verification actions for an unverified address", async () => {
    vi.useRealTimers();
    useAdminUsersMock.mockReturnValue(
      success(1, [user({ emailVerified: false })]),
    );
    render(<UserManagementPanel />);

    openRowMenu();
    expect(
      await screen.findByRole("menuitem", {
        name: "settings:adminUsers.actions.sendVerification",
      }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("menuitem", {
        name: "settings:adminUsers.actions.markEmailVerified",
      }),
    );
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(
      within(confirm).getByRole("button", {
        name: "settings:adminUsers.confirm.markEmailVerified.action",
      }),
    );

    await waitFor(() =>
      expect(credentialMocks.markEmailVerified).toHaveBeenCalledWith(
        expect.objectContaining({ id: "user-1" }),
      ),
    );
    expect(credentialMocks.sendVerification).not.toHaveBeenCalled();
  });

  it("passes filters to the query and returns to the first page", async () => {
    useAdminUsersMock.mockReturnValue(success(60));
    render(<UserManagementPanel initialRole="admin" />);
    expect(useAdminUsersMock.mock.calls.at(-1)?.[2]).toEqual({ role: "admin" });
    expect(
      screen.getByRole("button", { name: "settings:adminUsers.filters.clear" }),
    ).toBeTruthy();
    goToThirdPage();
    vi.useRealTimers();

    await selectOption(
      screen.getByRole("combobox", {
        name: "settings:adminUsers.filters.email",
      }),
      "settings:adminUsers.filters.unverified",
    );

    await waitFor(() =>
      expect(useAdminUsersMock.mock.calls.at(-1)?.[2]).toEqual({
        role: "admin",
        emailVerified: "false",
      }),
    );
    expect(lastPageArgument()).toBe(0);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "settings:adminUsers.filters.clear",
      }),
    );
    expect(useAdminUsersMock.mock.calls.at(-1)?.[2]).toEqual({});
  });

  it("creates a user without a password after correcting a blank name", async () => {
    vi.useRealTimers();
    useAdminUsersMock.mockReturnValue(success(1));
    render(<UserManagementPanel />);
    fireEvent.click(
      screen.getByRole("button", { name: "settings:adminUsers.create.open" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(dialog.querySelector('input[type="password"]')).toBeNull();
    const name = within(dialog).getByLabelText("settings:adminUsers.edit.name");
    fireEvent.change(name, { target: { value: "   " } });
    fireEvent.change(
      within(dialog).getByLabelText("settings:adminUsers.edit.email"),
      {
        target: { value: "Nora@Example.com" },
      },
    );
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "settings:adminUsers.create.submit",
      }),
    );
    expect(
      await within(dialog).findByText(
        "settings:adminUsers.create.nameRequired",
      ),
    ).toBeTruthy();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(credentialMocks.createUser).not.toHaveBeenCalled();
    fireEvent.change(name, { target: { value: " Nora New " } });
    expect(
      within(dialog).queryByText("settings:adminUsers.create.nameRequired"),
    ).toBeNull();
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "settings:adminUsers.create.submit",
      }),
    );
    await waitFor(() =>
      expect(credentialMocks.createUser).toHaveBeenCalledWith({
        name: "Nora New",
        email: "nora@example.com",
        role: "user",
      }),
    );
  });
});
