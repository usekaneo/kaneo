import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { AdminSettings } from "@/fetchers/admin/settings-types";
import { RegistrationSection } from "./registration-section";

vi.mock("@/hooks/queries/admin/use-admin-access", () => ({
  default: () => ({ permissions: [] }),
}));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(cleanup);

const settings: AdminSettings = {
  instanceName: null,
  instanceUrl: null,
  registrationEnabled: true,
  passwordRegistrationEnabled: true,
  requireEmailVerification: false,
  defaultRole: "user",
  workspaceCreationRestricted: false,
  disabledIntegrations: [],
  lockedByEnv: [],
  emailDeliveryConfigured: true,
  canRequireEmailVerification: false,
  roles: [],
  integrationProviders: [],
};

it("waits for a successful email test before enabling verification and always allows turning it off", () => {
  const onChange = vi.fn();
  const section = (changes: Partial<AdminSettings>) => (
    <RegistrationSection
      settings={{ ...settings, ...changes }}
      pending={false}
      onChange={onChange}
    />
  );
  const { rerender } = render(section({}));
  const toggle = () =>
    screen.getByRole("switch", {
      name: "settings:adminSettings.requireEmailVerification",
    });
  expect(toggle()).toHaveAttribute("aria-disabled", "true");
  expect(
    screen.getByText("settings:adminEmail.codeSignInNeedsTest"),
  ).toBeInTheDocument();

  rerender(section({ canRequireEmailVerification: true }));
  fireEvent.click(toggle());
  expect(onChange).toHaveBeenCalledWith({ requireEmailVerification: true });

  rerender(
    section({ requireEmailVerification: true, emailDeliveryConfigured: false }),
  );
  fireEvent.click(toggle());
  expect(onChange).toHaveBeenLastCalledWith({
    requireEmailVerification: false,
  });
});
