import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { AdminEmailSettings } from "@/fetchers/admin/email-settings-types";
import { EmailSection } from "./email-section";

const state = vi.hoisted(() => ({
  role: "admin",
  query: vi.fn(),
  mutate: vi.fn(),
}));
vi.mock("@/components/providers/auth-provider/hooks/use-auth", () => ({
  default: () => ({ user: { id: "u1", role: state.role } }),
}));
vi.mock("@/hooks/queries/admin/use-admin-email-settings", () => ({
  ADMIN_EMAIL_SETTINGS_QUERY_KEY: ["admin", "email-settings"],
  default: state.query,
}));
vi.mock("@/hooks/mutations/admin/use-admin-email-mutation", () => ({
  default: () => ({ mutate: state.mutate, isPending: false }),
}));
vi.mock("@/hooks/mutations/admin/use-send-admin-test-email", () => ({
  default: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));

const settings: AdminEmailSettings = {
  lockedByEnv: false,
  codeSignInLockedByEnv: false,
  saved: {
    host: "smtp.example.com",
    port: 587,
    secure: false,
    username: "mailer",
    passwordConfigured: true,
    from: "kaneo@example.com",
    testedAt: null,
    codeSignInEnabled: false,
  },
};
const show = (data: AdminEmailSettings, verificationRequired = false) => {
  state.query.mockReturnValue({ data, isLoading: false, isError: false });
  render(<EmailSection verificationRequired={verificationRequired} />);
};

beforeEach(() => {
  state.role = "admin";
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("does not load or show email settings for other instance roles", () => {
  state.role = "operator";
  show(settings);
  expect(screen.queryByText("settings:adminEmail.title")).toBeNull();
  expect(state.query).not.toHaveBeenCalled();
});

it("offers no changes while the environment sets SMTP", () => {
  show({ ...settings, lockedByEnv: true });
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(screen.queryByRole("switch")).toBeNull();
});

it("keeps sign-in codes off until a test, then asks before turning on", () => {
  show(settings);
  expect(screen.getByRole("switch")).toHaveAttribute("aria-disabled", "true");
  cleanup();

  show({
    ...settings,
    saved: { ...settings.saved!, testedAt: "2026-12-29T10:00:00Z" },
  });
  fireEvent.click(screen.getByRole("switch"));
  expect(state.mutate).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: "settings:adminEmail.confirmAction" }),
  );
  expect(state.mutate).toHaveBeenCalledWith(true);
});

it("locks changes to the server while email verification is required", () => {
  show(settings, true);
  expect(
    screen.getByText("settings:adminEmail.verificationLock"),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "settings:adminEmail.edit" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "settings:adminEmail.remove" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "settings:adminSystem.email.send" }),
  ).toBeEnabled();
});
