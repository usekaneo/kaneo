import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { SidebarProvider } from "@/components/ui/sidebar";
import { WorkspaceSwitcher } from "./workspace-switcher";

const { navigate, setActive, showError, workspaces } = vi.hoisted(() => ({
  navigate: vi.fn(),
  setActive: vi.fn(),
  showError: vi.fn(),
  workspaces: [
    { id: "z", name: "Zeta" },
    { id: "b", name: "Beta" },
    { id: "a", name: "alpha" },
    ...Array.from({ length: 8 }, (_, i) => ({
      id: String(i + 1),
      name: "Team " + (i + 1),
    })),
  ],
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { resolvedLanguage: "en-US" },
  }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({ data: workspaces[0] }),
}));
vi.mock("@/hooks/queries/workspace/use-get-workspaces", () => ({
  default: () => ({ data: workspaces }),
}));
vi.mock("@/hooks/queries/config/use-get-config", () => ({
  default: () => ({}),
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({}), organization: { setActive } },
}));
vi.mock("@/lib/shortcuts/use-shortcut", () => ({ useShortcut: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: { error: showError } }));
vi.mock("@/components/search", () => ({ default: () => null }));
vi.mock("@/components/user-avatar", () => ({ UserAvatar: () => null }));
vi.mock("./shared/modals/create-workspace-modal", () => ({
  default: () => null,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function openMenu() {
  render(
    <SidebarProvider>
      <WorkspaceSwitcher />
    </SidebarProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Zeta" }));
  await screen.findByText("alpha");
}

it("limits shortcuts to the first nine sorted workspaces", async () => {
  await openMenu();
  const items = screen.getAllByRole("menuitem");
  expect(items[0]).toHaveTextContent(/^alpha.*1$/);
  expect(items[1]).toHaveTextContent(/^Beta.*2$/);
  expect(items[8]).toHaveTextContent(/^Team 7.*9$/);
  expect(items[9]).toHaveTextContent(/^Team 8$/);
  expect(items[10]).toHaveTextContent(/^Zeta$/);
  expect(fireEvent.keyDown(window, { key: "0", ctrlKey: true })).toBe(true);
  expect(setActive).not.toHaveBeenCalled();
});

it.each([
  { key: "1", ctrlKey: true, id: "a" },
  { key: "2", metaKey: true, id: "b" },
  { key: "9", ctrlKey: true, id: "7" },
])(
  "opens the sorted workspace for shortcut $key",
  async ({ id, ...shortcut }) => {
    setActive.mockResolvedValue({ error: null });
    await openMenu();
    expect(fireEvent.keyDown(window, shortcut)).toBe(false);
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: "/dashboard/workspace/$workspaceId",
        params: { workspaceId: id },
      }),
    );
    expect(setActive).toHaveBeenCalledWith({ organizationId: id });
  },
);

it("keeps the active workspace and reports a failed switch", async () => {
  setActive.mockResolvedValue({ error: { message: "Access changed" } });
  await openMenu();
  fireEvent.click(screen.getByText("Team 2"));
  await waitFor(() => expect(showError).toHaveBeenCalledWith("Access changed"));
  expect(navigate).not.toHaveBeenCalled();
});
