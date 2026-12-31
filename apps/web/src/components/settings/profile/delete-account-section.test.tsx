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
import { DeleteAccountSection } from "./delete-account-section";

const m = vi.hoisted(() => ({
  deleteAccount: vi.fn(),
  navigate: vi.fn(),
  clear: vi.fn(),
  error: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => m.navigate,
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ clear: m.clear }),
}));
vi.mock("@/hooks/mutations/use-delete-account", () => ({
  SESSION_TOO_OLD: "SESSION_TOO_OLD",
  default: () => ({ mutateAsync: m.deleteAccount, isPending: false }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: m.error },
}));

async function openDialog(email: string | undefined) {
  const { rerender } = render(<DeleteAccountSection email={email} />);
  fireEvent.click(
    screen.getByRole("button", {
      name: "settings:informationPage.deleteAccount.title",
    }),
  );
  const confirm = await screen.findByRole("button", {
    name: "settings:informationPage.deleteAccount.confirm",
  });
  const input = screen.getByLabelText(
    "settings:informationPage.deleteAccount.confirmLabel",
  );
  return { confirm, input, rerender };
}

describe("DeleteAccountSection", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    m.deleteAccount.mockResolvedValue(undefined);
    Object.defineProperty(Element.prototype, "getAnimations", {
      configurable: true,
      value: () => [],
    });
  });

  it("blocks deletion without an account email", async () => {
    const { confirm, rerender } = await openDialog(undefined);
    expect(confirm).toBeDisabled();

    rerender(<DeleteAccountSection email="" />);
    expect(confirm).toBeDisabled();
  });

  it("requires the whole email and ignores case and outer spaces", async () => {
    const { confirm, input } = await openDialog("jo@example.com");
    expect(confirm).toBeDisabled();
    fireEvent.change(input, { target: { value: "jo@example" } });
    expect(confirm).toBeDisabled();

    fireEvent.change(input, { target: { value: "  JO@example.com " } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    await waitFor(() => expect(m.deleteAccount).toHaveBeenCalled());
    expect(m.clear).toHaveBeenCalled();
    expect(m.navigate).toHaveBeenCalledWith({ to: "/auth/sign-in" });
  });

  it("explains a session that is too old to delete the account", async () => {
    m.deleteAccount.mockRejectedValue(new Error("SESSION_TOO_OLD"));
    const { input, confirm } = await openDialog("jo@example.com");
    fireEvent.change(input, { target: { value: "jo@example.com" } });
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(m.error).toHaveBeenCalledWith(
        "settings:informationPage.deleteAccount.sessionTooOld",
      ),
    );
    expect(m.clear).not.toHaveBeenCalled();
    expect(m.navigate).not.toHaveBeenCalled();
  });
});
