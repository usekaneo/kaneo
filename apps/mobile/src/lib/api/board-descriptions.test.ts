import { expect, it, vi } from "vite-plus/test";
import { loadFullBoard } from "./board";
import { request } from "./client";
import { api } from "./endpoints";

vi.mock("./client", () => ({ request: vi.fn() }));

it("requests summaries on every board page and drops notes returned by older servers", async () => {
  const task = {
    id: "t",
    description: "Full note",
    descriptionDeferred: false,
  };
  const data = {
    columns: [{ id: "todo", tasks: [task] }],
    plannedTasks: [{ ...task, id: "planned" }],
    archivedTasks: [{ ...task, id: "archived" }],
  };
  vi.mocked(request)
    .mockResolvedValueOnce({
      data,
      pagination: { totalPages: 2, relatedTotalPages: 2 },
    })
    .mockResolvedValueOnce({ data })
    .mockResolvedValueOnce({ data })
    .mockResolvedValueOnce(task);

  const board = await loadFullBoard("p");
  const deferred = { description: null, descriptionDeferred: true };
  expect(board.columns[0]?.tasks).toMatchObject([{ id: "t", ...deferred }]);
  expect(board.plannedTasks).toMatchObject([{ id: "planned", ...deferred }]);
  expect(board.archivedTasks).toMatchObject([{ id: "archived", ...deferred }]);
  expect(await api.task("t")).toMatchObject({ description: "Full note" });

  expect(
    vi.mocked(request).mock.calls.map(([, options]) => options?.query),
  ).toEqual([
    { page: 1, limit: 100, includeDescriptions: "false" },
    { page: 1, relatedPage: 2, limit: 100, includeDescriptions: "false" },
    { page: 2, limit: 100, includeDescriptions: "false" },
    { view: "detail" },
  ]);
});
