import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ComponentType } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import useGetLabelsByWorkspace from "@/hooks/queries/label/use-get-labels-by-workspace";
import { Route } from "./labels";

vi.mock("@/lib/i18n", () => ({ i18n: { t: (key: string) => key } }));

type TestLabel = {
  id: string;
  name: string;
  color: string;
  taskId: string | null;
  deletionStartedAt: string | null;
};

const m = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  labels: [] as TestLabel[],
  isPending: false,
  canCreate: true,
  canUpdate: true,
  canDelete: true,
  projectAccess: "all",
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/components/page-title", () => ({ default: () => null }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    workspace: { id: "workspace", name: "Workspace" },
    canCreateLabels: () => m.canCreate,
    canUpdateLabels: () => m.canUpdate,
    canDeleteLabels: () => m.canDelete,
  }),
}));
vi.mock("@/hooks/queries/label/use-get-labels-by-workspace", () => ({
  default: vi.fn(() => ({
    data: m.isPending ? undefined : m.labels,
    isPending: m.isPending,
    isError: false,
  })),
}));
vi.mock("@/hooks/queries/workspace-users/use-get-my-project-access", () => ({
  default: () => ({ data: { projectAccess: m.projectAccess } }),
}));
vi.mock("@/hooks/mutations/label/use-create-label", () => ({
  default: () => ({ mutateAsync: m.create, isPending: false }),
}));
vi.mock("@/hooks/mutations/label/use-update-label", () => ({
  default: () => ({ mutateAsync: m.update, isPending: false }),
}));
vi.mock("@/hooks/mutations/label/use-delete-label", () => ({
  default: () => ({ mutateAsync: m.remove, isPending: false }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { success: m.success, error: m.error },
}));

const Component = Route.options.component as ComponentType;

const bug: TestLabel = {
  id: "bug",
  name: "Bug",
  color: "red",
  taskId: null,
  deletionStartedAt: null,
};
const removing: TestLabel = {
  id: "root",
  name: "Old",
  color: "gray",
  taskId: null,
  deletionStartedAt: "2026-09-19T12:00:00Z",
};

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  m.labels = [bug];
  m.isPending = false;
  m.canCreate = true;
  m.canUpdate = true;
  m.canDelete = true;
  m.projectAccess = "all";
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    value: () => [],
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

describe("workspace labels list", () => {
  it("waits for the empty response and hides creation without permission", () => {
    m.canCreate = false;
    m.isPending = true;
    const { rerender } = render(<Component />);
    expect(screen.getAllByTestId("settings-row-skeleton")[0]).toBeVisible();
    expect(
      screen.queryByText("settings:workspaceLabels.emptyTitle"),
    ).toBeNull();

    m.isPending = false;
    m.labels = [];
    rerender(<Component />);
    expect(
      screen.getByText("settings:workspaceLabels.emptyTitle"),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", {
        name: "settings:workspaceLabels.newLabel",
      }),
    ).not.toBeInTheDocument();
  });

  it("shows shared labels without edit or delete actions to restricted members", () => {
    m.projectAccess = "selected";
    render(<Component />);
    expect(screen.getByText("Bug")).toBeVisible();
    expect(
      screen.queryByRole("button", {
        name: "settings:workspaceLabels.rowActions",
      }),
    ).not.toBeInTheDocument();
  });

  it("requests only definitions and hides the row menu without permissions", () => {
    m.canUpdate = false;
    m.canDelete = false;
    render(<Component />);
    expect(useGetLabelsByWorkspace).toHaveBeenCalledWith("workspace", {
      definitionsOnly: true,
    });
    expect(screen.getAllByText("Bug")).toHaveLength(1);
    expect(
      screen.queryByRole("button", {
        name: "settings:workspaceLabels.rowActions",
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "settings:workspaceLabels.editNamed",
      }),
    ).not.toBeInTheDocument();
  });
});

describe("creating and editing labels", () => {
  it("requires a name and creates the label with the chosen color", async () => {
    m.create.mockResolvedValue({ id: "new" });
    render(<Component />);
    fireEvent.click(
      screen.getByRole("button", { name: "settings:workspaceLabels.newLabel" }),
    );
    const dialog = await screen.findByRole("dialog");
    const form = dialog.querySelector("form") as HTMLFormElement;
    fireEvent.submit(form);
    expect(
      within(dialog).getByText("settings:workspaceLabels.nameRequired"),
    ).toBeInTheDocument();
    expect(m.create).not.toHaveBeenCalled();

    fireEvent.change(
      within(dialog).getByLabelText("settings:workspaceLabels.nameLabel"),
      { target: { value: "  Design  " } },
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Lavender" }));
    expect(
      within(dialog).getByRole("button", { name: "Lavender" }),
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.submit(form);

    await waitFor(() =>
      expect(m.create).toHaveBeenCalledWith({
        name: "Design",
        color: "purple",
        workspaceId: "workspace",
      }),
    );
    await waitFor(() => expect(m.success).toHaveBeenCalledOnce());
  });

  it("edits a label from its row without losing the color", async () => {
    m.update.mockResolvedValue({ id: "bug" });
    render(<Component />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:workspaceLabels.editNamed",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByLabelText("settings:workspaceLabels.nameLabel"),
    ).toHaveValue("Bug");
    fireEvent.change(
      within(dialog).getByLabelText("settings:workspaceLabels.nameLabel"),
      { target: { value: "Defect" } },
    );
    fireEvent.submit(dialog.querySelector("form") as HTMLFormElement);
    await waitFor(() =>
      expect(m.update).toHaveBeenCalledWith({
        id: "bug",
        name: "Defect",
        color: "red",
      }),
    );
  });
});

describe("deleting workspace labels", () => {
  it("asks for confirmation before deleting from the row menu", async () => {
    m.remove.mockResolvedValue({ id: "bug" });
    render(<Component />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:workspaceLabels.rowActions",
      }),
    );
    fireEvent.click(
      await screen.findByRole("menuitem", {
        name: "settings:workspaceLabels.deleteLabel",
      }),
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(m.remove).not.toHaveBeenCalled();
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "settings:workspaceLabels.deleteLabel",
      }),
    );
    await waitFor(() => expect(m.remove).toHaveBeenCalledWith({ id: "bug" }));
    await waitFor(() => expect(m.success).toHaveBeenCalledOnce());
  });

  it("locks a pending label and lets the user retry a failed deletion", async () => {
    m.labels = [removing];
    m.remove
      .mockRejectedValueOnce(new Error("Connection lost"))
      .mockResolvedValueOnce({ id: "root" });
    render(<Component />);
    expect(
      screen.getByText("settings:workspaceLabels.deletionPending"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "settings:workspaceLabels.rowActions",
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "settings:workspaceLabels.editNamed",
      }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:workspaceLabels.resumeDeletion",
      }),
    );
    const confirm = within(await screen.findByRole("alertdialog")).getByRole(
      "button",
      { name: "settings:workspaceLabels.resumeDeletion" },
    );
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(m.error).toHaveBeenCalledWith("Connection lost"),
    );
    expect(m.success).not.toHaveBeenCalled();
    expect(confirm).toBeVisible();

    fireEvent.click(confirm);
    await waitFor(() => expect(m.success).toHaveBeenCalledOnce());
    expect(m.remove).toHaveBeenNthCalledWith(2, { id: "root" });
  });
});
