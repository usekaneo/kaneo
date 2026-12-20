import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import type { NotificationPreferences } from "@/fetchers/notification-preferences/get-notification-preferences";
import { WorkspacesSection } from "./workspaces-section";

const upsertRule = vi.fn();
const deleteRule = vi.fn();

const config = vi.hoisted(() => ({ hasSmtp: true as boolean | undefined }));
vi.mock("@/hooks/queries/config/use-get-config", () => ({
  default: () => ({ data: config.hasSmtp === undefined ? undefined : config }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { workspaceName?: string; channels?: string }) =>
      options?.channels ??
      (options?.workspaceName ? `${key}|${options.workspaceName}` : key),
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("@/hooks/queries/workspace/use-get-workspaces", () => ({
  default: () => ({
    data: [
      { id: "w1", name: "Northwind" },
      { id: "w2", name: "acme" },
    ],
  }),
}));

vi.mock("@/hooks/queries/project/use-get-projects", () => ({
  default: () => ({
    data: [
      { id: "p1", name: "Roadmap" },
      { id: "p2", name: "Support" },
    ],
    isLoading: false,
  }),
}));

vi.mock(
  "@/hooks/mutations/notification-preferences/use-notification-preferences",
  () => ({
    useUpsertNotificationWorkspaceRule: () => ({
      mutateAsync: upsertRule,
      isPending: false,
    }),
    useDeleteNotificationWorkspaceRule: () => ({
      mutateAsync: deleteRule,
      isPending: false,
    }),
  }),
);

const preferences = {
  emailAddress: "mina@example.com",
  emailEnabled: true,
  gotifyConfigured: true,
  gotifyEnabled: false,
  ntfyConfigured: false,
  ntfyEnabled: false,
  webhookConfigured: false,
  webhookEnabled: false,
  workspaces: [
    {
      id: "r1",
      workspaceId: "w1",
      workspaceName: "Northwind",
      isActive: true,
      emailEnabled: true,
      gotifyEnabled: false,
      ntfyEnabled: false,
      webhookEnabled: false,
      projectMode: "all",
      selectedProjectIds: [],
      createdAt: "",
      updatedAt: "",
    },
  ],
} as unknown as NotificationPreferences;

describe("WorkspacesSection", () => {
  afterEach(cleanup);

  beforeEach(() => {
    config.hasSmtp = true;
    upsertRule.mockReset();
    upsertRule.mockResolvedValue(undefined);
    deleteRule.mockReset();
    deleteRule.mockResolvedValue(undefined);
  });

  it.each([false, undefined])(
    "shows only deliverable channels with hasSmtp=%s",
    (hasSmtp) => {
      config.hasSmtp = hasSmtp;
      const { rerender } = render(
        <WorkspacesSection preferences={preferences} />,
      );
      expect(
        screen.queryByText("settings:notificationsPage.statusSending"),
      ).toBeNull();
      rerender(
        <WorkspacesSection
          preferences={{
            ...preferences,
            gotifyEnabled: true,
            workspaces: preferences.workspaces.map((rule) => ({
              ...rule,
              gotifyEnabled: true,
            })),
          }}
        />,
      );
      expect(
        screen.getByText("settings:notificationsPage.statusSending"),
      ).toBeTruthy();
      expect(
        screen.getByText("settings:notificationsPage.gotifyTitle"),
      ).toBeTruthy();
    },
  );

  function openEmailRule(workspace: "Northwind" | "acme") {
    const name =
      workspace === "Northwind"
        ? "settings:notificationsPage.configureWorkspace|Northwind"
        : "settings:notificationsPage.setUpWorkspace|acme";
    fireEvent.click(screen.getByRole("button", { name }));
    return within(screen.getByRole("dialog")).getByRole("switch", {
      name: "settings:notificationsPage.emailTitle",
    });
  }

  async function saveRule() {
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "settings:notificationsPage.save" }),
      );
    });
  }

  it("does not erase a saved email preference when SMTP is unavailable", async () => {
    config.hasSmtp = false;
    render(<WorkspacesSection preferences={preferences} />);
    const email = openEmailRule("Northwind");
    expect(email).toBeChecked();
    expect(email).toHaveAccessibleDescription(
      "settings:adminSettings.requiresSmtp",
    );
    fireEvent.click(
      screen.getByRole("switch", {
        name: "settings:notificationsPage.ruleActiveLabel",
      }),
    );
    await saveRule();
    expect(upsertRule).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({ isActive: false, emailEnabled: true }),
      }),
    );
  });

  it.each([false, undefined])(
    "keeps email off for new rules without a confirmed transport (%s) and leaves custom channels available",
    async (hasSmtp) => {
      config.hasSmtp = hasSmtp;
      render(
        <WorkspacesSection
          preferences={{
            ...preferences,
            gotifyEnabled: true,
            ntfyConfigured: true,
            ntfyEnabled: true,
            webhookConfigured: true,
            webhookEnabled: true,
          }}
        />,
      );
      const email = openEmailRule("acme");
      expect(email).toHaveAccessibleDescription(
        "settings:adminSettings.requiresSmtp",
      );
      expect(email).toHaveAttribute("data-disabled");
      expect(email).not.toBeChecked();
      fireEvent.click(email);
      await saveRule();
      expect(upsertRule).toHaveBeenCalledWith({
        workspaceId: "w2",
        json: expect.objectContaining({
          emailEnabled: false,
          gotifyEnabled: true,
          ntfyEnabled: true,
          webhookEnabled: true,
        }),
      });
    },
  );

  it("lets a user opt out of saved email during an outage without allowing a new opt-in", async () => {
    config.hasSmtp = false;
    render(<WorkspacesSection preferences={preferences} />);
    const email = openEmailRule("Northwind");
    fireEvent.click(email);
    expect(email).not.toBeChecked();
    expect(email).toHaveAttribute("data-disabled");
    fireEvent.click(email);
    await saveRule();
    expect(upsertRule).toHaveBeenCalledWith({
      workspaceId: "w1",
      json: expect.objectContaining({ emailEnabled: false }),
    });
  });

  it("does not save a new email opt-in if SMTP disappears while editing", async () => {
    const prefs = {
      ...preferences,
      workspaces: preferences.workspaces.map((rule) => ({
        ...rule,
        emailEnabled: false,
      })),
    };
    const { rerender } = render(<WorkspacesSection preferences={prefs} />);
    const email = openEmailRule("Northwind");
    fireEvent.click(email);
    expect(email).toBeChecked();
    config.hasSmtp = false;
    rerender(<WorkspacesSection preferences={prefs} />);
    expect(email).not.toBeChecked();
    expect(email).toHaveAttribute("data-disabled");
    await saveRule();
    expect(upsertRule).toHaveBeenCalledWith({
      workspaceId: "w1",
      json: expect.objectContaining({ emailEnabled: false }),
    });
  });

  it.each([
    [{ emailEnabled: false }, "settings:notificationsPage.channelOff"],
    [{ emailAddress: null }, "settings:notificationsPage.channelNotConnected"],
  ] as const)(
    "respects the global channel restriction %j even with saved email",
    async (changes, reason) => {
      config.hasSmtp = false;
      render(
        <WorkspacesSection preferences={{ ...preferences, ...changes }} />,
      );
      const email = openEmailRule("Northwind");
      expect(email).toHaveAccessibleDescription(reason);
      expect(email).not.toBeChecked();
      expect(email).toHaveAttribute("data-disabled");
      await saveRule();
      expect(upsertRule).toHaveBeenCalledWith({
        workspaceId: "w1",
        json: expect.objectContaining({ emailEnabled: false }),
      });
    },
  );

  it("summarizes each workspace and offers configure or set up", () => {
    render(<WorkspacesSection preferences={preferences} />);

    expect(screen.getByText("N")).toBeTruthy();
    expect(screen.getByText("A")).toBeTruthy();
    expect(
      screen.getByText("settings:notificationsPage.statusSending"),
    ).toBeTruthy();
    expect(
      screen.getByText("settings:notificationsPage.onlyInKaneo"),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "settings:notificationsPage.configureWorkspace|Northwind",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "settings:notificationsPage.setUpWorkspace|acme",
      }),
    ).toBeTruthy();
  });

  it.each([
    ["that is paused", { isActive: false }, true],
    ["without an enabled channel", { emailEnabled: false }, false],
    [
      "with only a paused channel",
      { emailEnabled: false, gotifyEnabled: true },
      false,
    ],
    [
      "without any selected projects",
      { projectMode: "selected" as const },
      false,
    ],
  ] as const)("does not report sending for a rule %s", (_, changes, paused) => {
    render(
      <WorkspacesSection
        preferences={{
          ...preferences,
          workspaces: preferences.workspaces.map((rule) => ({
            ...rule,
            ...changes,
          })),
        }}
      />,
    );

    expect(
      screen.queryByText("settings:notificationsPage.statusSending"),
    ).toBeNull();
    expect(
      screen.getAllByText("settings:notificationsPage.onlyInKaneo"),
    ).toHaveLength(2);
    expect(
      screen.queryByText("settings:notificationsPage.statusPaused") !== null,
    ).toBe(paused);
  });

  it("sets up a rule with only available channels and selected projects", async () => {
    render(<WorkspacesSection preferences={preferences} />);

    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:notificationsPage.setUpWorkspace|acme",
      }),
    );
    const dialog = within(screen.getByRole("dialog"));

    expect(
      dialog.getByText("settings:notificationsPage.ruleDialogTitle|acme"),
    ).toBeTruthy();
    expect(
      dialog.queryByRole("button", {
        name: "settings:notificationsPage.stopSending",
      }),
    ).toBeNull();
    expect(
      dialog
        .getByRole("switch", { name: "settings:notificationsPage.gotifyTitle" })
        .hasAttribute("data-disabled"),
    ).toBe(true);
    expect(
      dialog.getByText("settings:notificationsPage.statusPaused"),
    ).toBeTruthy();
    expect(
      dialog.getAllByText("settings:notificationsPage.channelNotConnected"),
    ).toHaveLength(2);

    fireEvent.click(
      dialog.getByRole("button", {
        name: "settings:notificationsPage.someProjects",
      }),
    );
    fireEvent.click(dialog.getByRole("checkbox", { name: "Support" }));

    await act(async () => {
      fireEvent.click(
        dialog.getByRole("button", { name: "settings:notificationsPage.save" }),
      );
    });

    expect(upsertRule).toHaveBeenCalledWith({
      workspaceId: "w2",
      json: {
        isActive: true,
        emailEnabled: true,
        gotifyEnabled: false,
        ntfyEnabled: false,
        webhookEnabled: false,
        projectMode: "selected",
        selectedProjectIds: ["p2"],
      },
    });
  });

  it("asks before it stops sending from a workspace", async () => {
    render(<WorkspacesSection preferences={preferences} />);

    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:notificationsPage.configureWorkspace|Northwind",
      }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "settings:notificationsPage.stopSending",
      }),
    );
    expect(deleteRule).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", {
          name: "settings:notificationsPage.stopSending",
        }),
      );
    });

    expect(deleteRule).toHaveBeenCalledWith("w1");
  });
});
