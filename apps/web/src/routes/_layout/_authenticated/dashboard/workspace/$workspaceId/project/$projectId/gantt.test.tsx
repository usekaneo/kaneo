import { expect, it, vi } from "vite-plus/test";
import { Route } from "./gantt";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
  redirect: (options: unknown) => ({ redirect: options }),
}));

type RedirectRoute = {
  validateSearch: (search: Record<string, unknown>) => { taskId?: string };
  beforeLoad: (context: {
    params: { workspaceId: string; projectId: string };
    search: { taskId?: string };
  }) => void;
};

const route = Route as unknown as RedirectRoute;
const params = { workspaceId: "w1", projectId: "p1" };

it("redirects legacy Gantt bookmarks to the plugin with only the selected task", () => {
  const search = route.validateSearch({ taskId: "t1", extra: 1 });
  expect(search).toEqual({ taskId: "t1" });
  expect(() => route.beforeLoad({ params, search })).toThrow(
    expect.objectContaining({
      redirect: {
        to: "/dashboard/workspace/$workspaceId/project/$projectId/plugin/$pluginId/$viewId",
        params: { ...params, pluginId: "gantt", viewId: "timeline" },
        search: { taskId: "t1" },
        replace: true,
      },
    }),
  );
});
