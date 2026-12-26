import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { AutomationsSection } from "@/components/project/automations/automations-section";
import { REPOSITORY_PROVIDERS } from "@/components/project/automations/repository-providers";
import type { IntegrationState } from "@/components/project/integrations/get-integration-status";

const m = vi.hoisted(() => ({
  states: {} as Record<string, IntegrationState>,
  canUpdate: true,
}));

vi.mock("@/lib/i18n", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en-US" },
  }),
  Trans: ({
    i18nKey,
    values,
  }: {
    i18nKey: string;
    values: Record<string, string>;
  }) => `${i18nKey} ${JSON.stringify(values)}`,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => (
    <a href="/integrations">{children}</a>
  ),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({ canUpdateProjects: () => m.canUpdate }),
}));
vi.mock("@/components/project/automations/use-repository-connections", () => ({
  useRepositoryConnections: () =>
    REPOSITORY_PROVIDERS.map((provider) => ({
      ...provider,
      status: {
        state: m.states[provider.id] ?? "disconnected",
        detail: provider.id === "github" ? "acme/website" : undefined,
      },
    })),
}));
vi.mock("@/hooks/queries/column/use-get-columns", () => ({
  useGetColumns: () => ({
    isLoading: false,
    data: [
      { id: "c1", name: "To Do", slug: "to-do", icon: null, isFinal: false },
      { id: "c2", name: "Done", slug: "done", icon: null, isFinal: true },
    ],
  }),
}));
vi.mock("@/hooks/queries/workflow-rule/use-get-workflow-rules", () => ({
  useGetWorkflowRules: () => ({
    isLoading: false,
    data: [
      {
        id: "r1",
        integrationType: "github",
        eventType: "pr_merged",
        columnId: "c2",
      },
    ],
  }),
}));
vi.mock("@/hooks/mutations/workflow-rule/use-upsert-workflow-rule", () => ({
  useUpsertWorkflowRule: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/hooks/mutations/workflow-rule/use-delete-workflow-rule", () => ({
  useDeleteWorkflowRule: () => ({ mutateAsync: vi.fn() }),
}));

describe("AutomationsSection", () => {
  beforeEach(() => {
    m.states = {};
    m.canUpdate = true;
  });
  afterEach(cleanup);

  it("offers a link to integrations when no repository is connected", () => {
    render(<AutomationsSection projectId="p1" />);
    expect(
      screen.getByRole("link", {
        name: "settings:workflowEditor.openIntegrations",
      }),
    ).toBeInTheDocument();
  });

  it("shows a card per connected provider and lists the others", () => {
    m.states = { github: "connected" };
    const { rerender } = render(<AutomationsSection projectId="p1" />);

    expect(screen.getByText("acme/website")).toBeInTheDocument();
    expect(screen.queryByText("Gitea")).toBeNull();
    expect(screen.getAllByRole("combobox")).toHaveLength(6);
    expect(
      screen.getByText("settings:workflowEditor.events.issue_reopened"),
    ).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
    const note = screen.getByText(/settings:workflowEditor.connectMore/);
    for (const name of ["Tangled", "Gitea", "GitLab"]) {
      expect(note).toHaveTextContent(name);
    }
    m.canUpdate = false;
    rerender(<AutomationsSection projectId="p1" />);
    const rules = screen.getAllByRole("combobox");
    expect(rules).toHaveLength(6);
    for (const rule of rules) expect(rule).toHaveAttribute("data-disabled");
  });

  it("marks paused providers and hides the note when all are set up", () => {
    m.states = {
      github: "connected",
      gitea: "paused",
      gitlab: "connected",
      tangled: "connected",
    };
    render(<AutomationsSection projectId="p1" />);
    expect(
      screen.getByText("settings:projectIntegrations.statusPaused"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/settings:workflowEditor.connectMore/),
    ).toBeNull();
  });

  it("offers only the editable branch push rule on Tangled", () => {
    m.states = { tangled: "connected" };
    render(<AutomationsSection projectId="p1" />);
    expect(
      screen.getByText("settings:workflowEditor.events.branch_push"),
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox")).not.toHaveAttribute("data-disabled");
  });
});
