import { cleanup, render, screen } from "@testing-library/react";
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
  Trans: () => null,
}));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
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

  it("keeps paused rules visible and locks every selector on permission loss", () => {
    m.states = { github: "paused" };
    const { rerender } = render(<AutomationsSection projectId="p1" />);

    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(
      screen.getByText("settings:projectIntegrations.statusPaused"),
    ).toBeVisible();
    for (const rule of screen.getAllByRole("combobox"))
      expect(rule).not.toHaveAttribute("data-disabled");
    m.canUpdate = false;
    rerender(<AutomationsSection projectId="p1" />);
    const rules = screen.getAllByRole("combobox");
    expect(rules).toHaveLength(6);
    for (const rule of rules) expect(rule).toHaveAttribute("data-disabled");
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
