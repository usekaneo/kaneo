import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { AdminGithubAppSettings } from "@/fetchers/admin/github-app-types";
import { GithubSection } from "./github-section";

const state = vi.hoisted(() => ({
  role: "admin",
  query: vi.fn(),
  mutate: vi.fn(),
}));
vi.mock("@/components/providers/auth-provider/hooks/use-auth", () => ({
  default: () => ({ user: { id: "u1", role: state.role } }),
}));
vi.mock("@/hooks/queries/admin/use-admin-github-app", () => ({
  default: state.query,
}));
vi.mock("@/hooks/mutations/admin/use-admin-github-app-mutation", () => ({
  default: () => ({ mutate: state.mutate, isPending: false }),
}));
vi.mock(
  "@/components/project/github-integration/github-link-account-button",
  () => ({
    GithubLinkAccountButton: () => <button type="button">link</button>,
  }),
);
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({
    t: (key: string, values?: { count?: number }) =>
      values?.count === undefined ? key : `${key}:${values.count}`,
  }),
}));

const app = {
  appId: "1001",
  name: "Kaneo",
  owner: "octo",
  url: "https://github.com/apps/kaneo",
  settingsUrl: "https://github.com/settings/apps/kaneo",
  installUrl: "https://github.com/apps/kaneo/installations/new",
  signInEnabled: false,
  accountLinked: false,
  createdAt: "2026-12-29T10:00:00Z",
};
const settings: AdminGithubAppSettings = {
  lockedByEnv: false,
  signInLockedByEnv: false,
  publicUrl: true,
  connectedProjects: 2,
  githubOnlyUsers: 3,
  app,
};
const show = (data: AdminGithubAppSettings) => {
  state.query.mockReturnValue({ data, isLoading: false, isError: false });
  render(<GithubSection />);
};

beforeEach(() => {
  state.role = "admin";
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("does not load GitHub settings for other instance roles", () => {
  state.role = "operator";
  show(settings);
  expect(state.query).not.toHaveBeenCalled();
});

it("offers no changes while the environment sets the App", () => {
  show({ ...settings, lockedByEnv: true });
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(screen.queryByRole("switch")).toBeNull();
});

it("explains why an instance without a public address can't create an App", () => {
  show({ ...settings, app: null, publicUrl: false });
  expect(screen.getByText("settings:adminGithub.needsPublicUrl")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "settings:adminGithub.create" }),
  ).toBeDisabled();
});

it("keeps sign-in off until the administrator links their account", () => {
  show(settings);
  expect(screen.getByRole("switch")).toHaveAttribute("aria-disabled", "true");
  cleanup();
  show({ ...settings, app: { ...app, accountLinked: true } });
  fireEvent.click(screen.getByRole("switch"));
  expect(state.mutate).toHaveBeenCalledWith({
    appId: "1001",
    enabled: true,
  });
});

it("helps add the logo GitHub only accepts by hand", () => {
  show(settings);
  fireEvent.click(
    screen.getByRole("button", { name: "settings:adminGithub.addLogo" }),
  );
  expect(screen.getByText("settings:adminGithub.openOnGithub")).toHaveAttribute(
    "href",
    "https://github.com/settings/apps/kaneo",
  );
  expect(screen.getByText("settings:adminGithub.downloadLogo")).toHaveAttribute(
    "download",
    "kaneo-logo.png",
  );
});

it("shows who and what is affected before removing or turning off", () => {
  show({
    ...settings,
    app: { ...app, accountLinked: true, signInEnabled: true },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "settings:adminGithub.remove" }),
  );
  expect(screen.getByText(/removeProjects:2.*githubOnlyUsers:3/)).toBeTruthy();
  expect(state.mutate).not.toHaveBeenCalled();
  cleanup();

  show({
    ...settings,
    app: { ...app, accountLinked: true, signInEnabled: true },
  });
  fireEvent.click(screen.getByRole("switch"));
  expect(state.mutate).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: "settings:adminGithub.turnOff" }),
  );
  expect(state.mutate).toHaveBeenCalledWith({
    appId: "1001",
    enabled: false,
  });
});
