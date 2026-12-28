import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { ImportRun } from "@/fetchers/import/get-import-run";
import { ImportRunHistory } from "./import-run-history";
import { useImportRunFinished } from "./use-import-run-finished";

const runs = vi.hoisted(() => [{ id: "run", status: "running" }]);
vi.mock("@/hooks/queries/import/use-import-runs", () => ({
  default: () => ({ data: runs }),
}));
vi.mock("./import-run-history-row", () => ({
  ImportRunHistoryRow: () => null,
}));
vi.mock("./import-source-definitions", () => ({
  getImportSource: () => ({ name: "Test" }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(cleanup);

it.each(["history", "detail"])(
  "refreshes only the imported workspace's labels when %s finishes",
  (view) => {
    const client = new QueryClient();
    const full = ["labels", "w"];
    const settings = [...full, "definitions"];
    const other = ["labels", "other", "definitions"];
    for (const key of [full, settings, other]) client.setQueryData(key, []);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    if (view === "history") {
      const history = render(<ImportRunHistory workspaceId="w" />, { wrapper });
      runs[0].status = "completed";
      history.rerender(<ImportRunHistory workspaceId="w" />);
    } else {
      const detail = renderHook(
        (status: ImportRun["status"]) =>
          useImportRunFinished({
            id: "run",
            source: "kaneo",
            status,
            includeComments: false,
            message: null,
            error: null,
            createdAt: "2026-01-01",
            finishedAt: null,
            workspaceId: "w",
            projects: [
              {
                sourceId: "source",
                name: "Imported",
                status: "completed",
                warnings: [],
                projectId: "p",
                projectSlug: "P",
                error: null,
                counts: {
                  columns: 1,
                  tasks: 1,
                  labels: 1,
                  comments: 0,
                  assignees: 0,
                  relations: 0,
                },
              },
            ],
          }),
        { wrapper, initialProps: "running" as ImportRun["status"] },
      );
      detail.rerender("completed");
    }
    expect(client.getQueryState(settings)?.isInvalidated).toBe(true);
    expect(client.getQueryState(full)?.isInvalidated).toBe(true);
    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
  },
);
