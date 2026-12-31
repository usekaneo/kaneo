import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { LanguageRow } from "./language-row";

const m = vi.hoisted(() => ({
  managedFields: [] as string[],
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { provider?: string }) =>
      options?.provider ? `${key}|${options.provider}` : key,
  }),
}));
vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({ locale: "de-DE", setLocale: vi.fn() }),
}));
vi.mock("@/hooks/queries/user/use-managed-profile-fields", () => ({
  default: () => m.managedFields,
}));
vi.mock("@/hooks/queries/config/use-get-config", () => ({
  default: () => ({
    data: { customOAuthName: null, customOAuthAccountUrl: ACCOUNT_URL },
  }),
}));

const ACCOUNT_URL = "https://keycloak.example.com/realms/acme/account";

function languagePicker() {
  return screen.getByRole("combobox", {
    name: "settings:preferencesPage.language",
  });
}

describe("LanguageRow", () => {
  afterEach(cleanup);

  it("lets people pick a language when it is not managed", () => {
    m.managedFields = ["name", "image"];
    render(<LanguageRow />);

    expect(languagePicker()).not.toHaveAttribute("data-disabled");
    expect(screen.queryByText("settings:managedProfile.note")).toBeNull();
  });

  it("disables a managed locale and links to the unnamed SSO provider", () => {
    m.managedFields = ["locale"];
    render(<LanguageRow />);

    expect(languagePicker()).toHaveAttribute("data-disabled");
    expect(screen.getByText("settings:managedProfile.note")).toBeTruthy();
    const link = screen.getByRole("link", {
      name: "settings:managedProfile.edit|auth:providers.sso",
    });
    expect(link).toHaveAttribute("href", ACCOUNT_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });
});
