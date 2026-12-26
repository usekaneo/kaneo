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
import { ProfilePage } from "./profile-page";

const m = vi.hoisted(() => ({
  managedFields: [] as string[],
  accountUrl: null as string | null,
  remove: vi.fn(),
  refetchUser: vi.fn(),
  user: {
    id: "user-1",
    name: "Jane Doe",
    email: "jane@example.com",
    image: null as string | null,
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { provider?: string }) =>
      options?.provider ? `${key}|${options.provider}` : key,
  }),
}));
vi.mock("@/components/providers/auth-provider/hooks/use-auth", () => ({
  default: () => ({ user: m.user, refetchUser: m.refetchUser }),
}));
vi.mock("@/hooks/queries/user/use-managed-profile-fields", () => ({
  default: () => m.managedFields,
}));
vi.mock("@/hooks/queries/config/use-get-config", () => ({
  default: () => ({
    data: { customOAuthName: "Keycloak", customOAuthAccountUrl: m.accountUrl },
  }),
}));
vi.mock("@/hooks/mutations/use-update-user-profile", () => ({
  default: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/hooks/mutations/use-update-user-avatar", () => ({
  default: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/mutations/use-remove-user-avatar", () => ({
  default: () => ({ mutateAsync: m.remove, isPending: false }),
}));
vi.mock("@/components/settings/profile/delete-account-section", () => ({
  DeleteAccountSection: () => null,
}));
vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const ACCOUNT_URL = "https://keycloak.example.com/realms/acme/account";

function nameInput() {
  return screen.getByRole("textbox", {
    name: "settings:informationPage.fullName",
  });
}

function avatarButton(action: "upload" | "remove") {
  return screen.queryByRole("button", {
    name: `settings:informationPage.avatar.${action}`,
  });
}

async function removeAvatar() {
  fireEvent.click(
    screen.getByRole("button", {
      name: "settings:informationPage.avatar.remove",
    }),
  );
  await waitFor(() => expect(m.refetchUser).toHaveBeenCalled());
  expect(m.remove).toHaveBeenCalled();
}

describe("ProfilePage", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    m.managedFields = [];
    m.accountUrl = null;
    m.user.image = "https://id.example.com/jane.png";
  });

  it("lets people edit their name and remove an unmanaged picture", async () => {
    const { rerender } = render(<ProfilePage />);
    expect(nameInput()).toBeEnabled();
    await removeAvatar();

    m.user.image = null;
    rerender(<ProfilePage />);
    expect(avatarButton("remove")).toBeNull();
    expect(avatarButton("upload")).toBeEnabled();
  });

  it("directs edits of managed names and pictures to the provider", () => {
    m.managedFields = ["name", "image"];
    m.accountUrl = ACCOUNT_URL;
    render(<ProfilePage />);

    expect(nameInput()).toBeDisabled();
    expect(nameInput()).toHaveValue("Jane Doe");
    expect(avatarButton("upload")).toBeNull();
    expect(avatarButton("remove")).toBeNull();
    const links = screen.getAllByRole("link", {
      name: "settings:managedProfile.edit|Keycloak",
    });
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute("href", ACCOUNT_URL);
    }
  });

  it("still lets a managed user remove an earlier Kaneo upload", async () => {
    m.managedFields = ["image"];
    m.user.image = "/api/user/avatar/avatar-1";
    render(<ProfilePage />);

    expect(avatarButton("upload")).toBeNull();
    expect(nameInput()).toBeEnabled();
    expect(screen.queryByRole("link")).toBeNull();
    await removeAvatar();
  });
});
