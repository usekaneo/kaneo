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
import { ChangePasswordSettings } from "./change-password-settings";

const m = vi.hoisted(() => ({
  changePassword: vi.fn(),
}));
let accounts: Array<{ providerId: string }> | undefined = [];
let isError = false;

vi.mock("@/lib/i18n", () => ({ i18n: { t: (key: string) => key } }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/hooks/queries/use-list-accounts", () => ({
  default: () => ({ data: accounts, isLoading: false, isError }),
}));

vi.mock("@/hooks/mutations/use-change-password", () => ({
  default: () => ({ mutateAsync: m.changePassword, isPending: false }),
}));

vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

function openDialog() {
  render(<ChangePasswordSettings />);
  fireEvent.click(
    screen.getByRole("button", {
      name: "settings:securityPage.changePassword",
    }),
  );
}

function fillField(labelKey: string, value: string) {
  fireEvent.change(screen.getByLabelText(labelKey), {
    target: { value },
  });
}

function submitButton() {
  return screen.getByRole("button", { name: "settings:securityPage.submit" });
}

describe("ChangePasswordSettings", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    m.changePassword.mockResolvedValue(undefined);
    accounts = [{ providerId: "credential" }];
    isError = false;
  });

  it("explains why there is no password for an account without one", () => {
    accounts = [{ providerId: "google" }];
    render(<ChangePasswordSettings />);

    expect(
      screen.getByText("settings:securityPage.noPassword.title"),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: "settings:securityPage.changePassword",
      }),
    ).toBeNull();
  });

  it("shows an error instead of the action when accounts fail to load", () => {
    accounts = undefined;
    isError = true;
    render(<ChangePasswordSettings />);

    expect(screen.getByText("common:error.messages.unknown")).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: "settings:securityPage.changePassword",
      }),
    ).toBeNull();
    expect(
      screen.queryByText("settings:securityPage.noPassword.title"),
    ).toBeNull();
  });

  it("flags a new password that equals the current one", async () => {
    openDialog();

    fillField("settings:securityPage.currentPassword", "samepass12");
    fillField("settings:securityPage.newPassword", "samepass12");
    fillField("settings:securityPage.confirmPassword", "samepass12");

    expect(
      await screen.findByText("settings:securityPage.validation.sameAsCurrent"),
    ).toBeTruthy();
    expect(submitButton()).toBeDisabled();
  });

  it("allows a password change only after correcting the confirmation", async () => {
    openDialog();
    expect(submitButton()).toBeDisabled();
    expect(
      screen.getByLabelText("settings:securityPage.newPassword"),
    ).toHaveAttribute("type", "password");

    fillField("settings:securityPage.currentPassword", "oldpass12");
    fillField("settings:securityPage.newPassword", "newpass12");
    fillField("settings:securityPage.confirmPassword", "different12");
    expect(
      await screen.findByText("settings:securityPage.validation.mismatch"),
    ).toBeVisible();
    expect(submitButton()).toBeDisabled();

    fillField("settings:securityPage.confirmPassword", "newpass12");

    await waitFor(() => expect(submitButton()).toBeEnabled());
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(m.changePassword).toHaveBeenCalledExactlyOnceWith({
        currentPassword: "oldpass12",
        newPassword: "newpass12",
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByLabelText("settings:securityPage.currentPassword"),
      ).toBeNull(),
    );
  });
});
