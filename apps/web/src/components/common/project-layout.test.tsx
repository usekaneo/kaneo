import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  BoardLayout,
  ProjectRoute,
} from "@/components/project/views/project-views";
import { HttpError } from "@/lib/http-error";
import type { ProjectPluginView } from "@/lib/plugins/runtime/use-project-plugin-views";
import {
  type TaskLayout,
  useUserPreferencesStore,
} from "@/store/user-preferences";
import ProjectLayout from "./project-layout";

const project = vi.hoisted(() => ({
  current: { data: undefined, error: null } as {
    data: { name: string } | undefined;
    error: unknown;
  },
}));

const agentConfig = vi.hoisted(() => ({ enabled: false }));
const router = vi.hoisted(() => ({
  navigate:
    vi.fn<
      (location: {
        to: string;
        search?: { returnTo?: TaskLayout; layout?: BoardLayout };
      }) => void
    >(),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => router.navigate,
  useLocation: () => ({ pathname: "/board" }),
  useSearch: () => undefined,
  useRouter: () => ({
    buildLocation: ({
      to,
      search,
    }: {
      to: string;
      search?: Record<string, string>;
    }) => ({
      href: search ? `${to}?${new URLSearchParams(search)}` : to,
    }),
  }),
  Link: ({ children, to }: { children: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));
const plugin = vi.hoisted(() => ({
  views: [] as ProjectPluginView[],
}));

vi.mock(
  "@/lib/plugins/runtime/use-project-plugin-views",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@/lib/plugins/runtime/use-project-plugin-views")
    >()),
    useProjectPluginViews: () => plugin.views,
  }),
);
vi.mock("@/components/project/views/use-project-view-shortcuts", () => ({
  useProjectViewShortcuts: () => undefined,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/queries/project/use-get-project", () => ({
  default: () => project.current,
}));
vi.mock("@/hooks/use-project-websocket", () => ({
  useProjectWebSocket: () => undefined,
}));
vi.mock("@/components/common/layout", () => {
  const Layout = ({ children }: { children: ReactNode }) => <>{children}</>;
  Layout.Header = ({ children }: { children: ReactNode }) => <>{children}</>;
  Layout.Content = ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  );
  Layout.Aside = ({ children }: { children: ReactNode }) => <>{children}</>;
  return { default: Layout };
});
vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));
vi.mock("@/components/common/header/mobile-project-nav", () => ({
  default: () => null,
}));
vi.mock("@/components/common/header/project-crumb-select", () => ({
  default: () => null,
}));
vi.mock("@/components/common/header/workspace-crumb-select", () => ({
  default: () => null,
}));
vi.mock("@/components/shared/modals/create-project-modal", () => ({
  default: () => null,
}));
vi.mock("@/components/page-title", () => ({ default: () => null }));
vi.mock("@/hooks/queries/agent/use-agent-config", () => ({
  default: () => ({ data: agentConfig }),
}));
vi.mock("@/components/agent/agent-button", () => ({
  AgentButton: () => <button type="button">Agent</button>,
}));
vi.mock("@/components/agent/agent-panel", () => ({ AgentPanel: () => null }));

const PLUGIN_PATH =
  "/dashboard/workspace/$workspaceId/project/$projectId/plugin/$pluginId/$viewId";
const BOARD_PATH = "/dashboard/workspace/$workspaceId/project/$projectId/board";
const BACKLOG_PATH =
  "/dashboard/workspace/$workspaceId/project/$projectId/backlog";

const timeline: ProjectPluginView = {
  pluginId: "gantt",
  viewId: "timeline",
  title: "Timeline",
  icon: undefined,
  shortcut: "g",
};

afterEach(() => {
  cleanup();
  agentConfig.enabled = false;
  plugin.views = [];
  router.navigate.mockReset();
  useUserPreferencesStore.setState({ taskLayout: "board", viewMode: "board" });
});

function renderLayout() {
  render(
    <ProjectLayout
      projectId="project-1"
      workspaceId="workspace-1"
      activeView="board"
      toolbar={<button type="button">Toolbar action</button>}
      summary={<span>5 tasks</span>}
    >
      <p>Board content</p>
    </ProjectLayout>,
  );
}

describe("ProjectLayout access states", () => {
  it("replaces the board with a no-access state on 403", () => {
    project.current = { data: undefined, error: new HttpError(403, "denied") };
    renderLayout();

    expect(
      screen.getByRole("heading", {
        name: "workspace:projects.unavailable.noAccessTitle",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", {
        name: "workspace:projects.unavailable.backToWorkspace",
      }),
    ).toBeVisible();
    expect(screen.queryByText("Board content")).toBeNull();
    expect(screen.queryByText("Toolbar action")).toBeNull();
  });

  it("shows a not-found state on 404", () => {
    project.current = { data: undefined, error: new HttpError(404, "gone") };
    renderLayout();

    expect(
      screen.getByRole("heading", {
        name: "workspace:projects.unavailable.notFoundTitle",
      }),
    ).toBeVisible();
  });

  it("renders the project when it loads", () => {
    project.current = { data: { name: "Alpha" }, error: null };
    renderLayout();

    expect(screen.getByText("Board content")).toBeVisible();
    expect(screen.getByText("Toolbar action")).toBeVisible();
    expect(screen.getByText("5 tasks")).toBeVisible();
  });

  it("marks tasks as current and links the backlog", () => {
    project.current = { data: { name: "Alpha" }, error: null };
    renderLayout();

    expect(
      screen
        .getByRole("link", { name: "tasks:title" })
        .getAttribute("aria-current"),
    ).toBe("page");
    const backlog = screen.getByRole("link", { name: "tasks:view.backlog" });
    expect(backlog.getAttribute("aria-current")).toBeNull();
    expect(backlog).toHaveAttribute("href", `${BACKLOG_PATH}?returnTo=board`);
  });

  it("shows the agent button only when the agent is enabled", () => {
    project.current = { data: { name: "Alpha" }, error: null };
    renderLayout();
    expect(screen.queryByRole("button", { name: "Agent" })).toBeNull();

    cleanup();
    agentConfig.enabled = true;
    renderLayout();
    expect(screen.getByRole("button", { name: "Agent" })).toBeVisible();
  });

  it("hides the agent button when the project is unavailable", () => {
    agentConfig.enabled = true;
    project.current = { data: undefined, error: new HttpError(403, "denied") };
    renderLayout();
    expect(screen.queryByRole("button", { name: "Agent" })).toBeNull();
  });

  it("treats an open plugin layout as a tasks layout", () => {
    project.current = { data: { name: "Alpha" }, error: null };
    plugin.views = [timeline];
    render(
      <ProjectLayout
        projectId="project-1"
        workspaceId="workspace-1"
        activeView="plugin:gantt:timeline"
      >
        <p>Timeline content</p>
      </ProjectLayout>,
    );

    const tasks = screen.getByRole("link", { name: "tasks:title" });
    expect(tasks.getAttribute("aria-current")).toBe("page");
    expect(tasks.getAttribute("href")).toBe(PLUGIN_PATH);
  });

  it.each([
    {
      start: "board",
      saved: "plugin:gantt:timeline",
      expected: BOARD_PATH,
      layout: "board",
    },
    {
      start: "plugin:gantt:timeline",
      saved: "board",
      expected: PLUGIN_PATH,
      layout: undefined,
    },
  ] as const)(
    "returns to $start through Backlog with $saved saved",
    ({ start, saved, expected, layout }) => {
      project.current = { data: { name: "Alpha" }, error: null };
      plugin.views = [timeline];
      useUserPreferencesStore.setState({ taskLayout: saved });
      const projectView = (
        activeView: ProjectRoute,
        tasksReturnTo?: TaskLayout,
      ) => (
        <ProjectLayout
          projectId="project-1"
          workspaceId="workspace-1"
          activeView={activeView}
          tasksReturnTo={tasksReturnTo}
        >
          <p>Project content</p>
        </ProjectLayout>
      );
      const { rerender } = render(projectView(start));

      const backlogLink = screen.getByRole("link", {
        name: "tasks:view.backlog",
      });
      expect(backlogLink).toHaveAttribute(
        "href",
        `${BACKLOG_PATH}?${new URLSearchParams({ returnTo: start })}`,
      );
      fireEvent.click(backlogLink);
      const backlog = router.navigate.mock.lastCall?.[0];
      expect(backlog?.to).toBe(BACKLOG_PATH);
      rerender(projectView("backlog", backlog?.search?.returnTo));

      const tasks = screen.getByRole("link", { name: "tasks:title" });
      expect(tasks).toHaveAttribute(
        "href",
        layout ? `${expected}?layout=${layout}` : expected,
      );
      fireEvent.click(tasks);
      expect(router.navigate.mock.lastCall?.[0].to).toBe(expected);
      expect(router.navigate.mock.lastCall?.[0].search?.layout).toBe(layout);
    },
  );

  it("sends the tasks tab to a remembered plugin layout while it is available", () => {
    project.current = { data: { name: "Alpha" }, error: null };
    useUserPreferencesStore.setState({ taskLayout: "plugin:gantt:timeline" });
    const renderBacklog = () =>
      render(
        <ProjectLayout
          projectId="project-1"
          workspaceId="workspace-1"
          activeView="backlog"
        >
          <p>Backlog content</p>
        </ProjectLayout>,
      );

    plugin.views = [timeline];
    renderBacklog();
    expect(
      screen.getByRole("link", { name: "tasks:title" }).getAttribute("href"),
    ).toBe(PLUGIN_PATH);

    cleanup();
    plugin.views = [];
    renderBacklog();
    expect(
      screen.getByRole("link", { name: "tasks:title" }).getAttribute("href"),
    ).toBe(`${BOARD_PATH}?layout=board`);
  });
});
