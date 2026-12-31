import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { UserAvatar } from "./user-avatar";

const { navigate, pending } = vi.hoisted(() => ({
  navigate: vi.fn(),
  pending: { data: undefined as { id: string }[] | undefined },
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/components/providers/auth-provider/hooks/use-auth", () => ({
  default: () => ({ user: { name: "Ada", email: "ada@example.com" } }),
}));
vi.mock("@/hooks/mutations/use-sign-out", () => ({
  default: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/queries/config/use-get-config", () => ({
  default: () => ({}),
}));
vi.mock("@/hooks/queries/invitation/use-pending-invitations", () => ({
  usePendingInvitations: () => pending,
}));
vi.mock("@/lib/shortcuts/use-shortcut", () => ({ useShortcut: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const invitations = (count: number) =>
  Array.from({ length: count }, (_, id) => ({ id: String(id) }));

it.each([
  { count: 2, label: "2" },
  { count: 100, label: "99+" },
])(
  "shows $label pending invitations and opens them from the menu",
  async ({ count, label }) => {
    pending.data = invitations(count);
    render(<UserAvatar />);

    fireEvent.click(
      screen.getByRole("button", {
        name: (name) => name.endsWith(`sidebar.invitations: ${label}`),
      }),
    );
    const item = await screen.findByRole("menuitem", {
      name: /navigation:sidebar\.invitations/,
    });
    expect(item.textContent).toContain(label);

    fireEvent.click(item);
    expect(navigate).toHaveBeenCalledWith({ to: "/dashboard/invitations" });
  },
);

it.each([undefined, []])(
  "hides the badge and menu item without pending invitations",
  async (data) => {
    pending.data = data;
    render(<UserAvatar />);

    fireEvent.click(screen.getByRole("button", { name: "AD" }));
    await screen.findByRole("menuitem", {
      name: "navigation:userMenu.settings",
    });
    expect(screen.queryByText(/sidebar\.invitations/)).toBeNull();
  },
);
