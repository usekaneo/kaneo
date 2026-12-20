import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { HttpError } from "@/lib/http-error";
import { toast } from "@/lib/toast";
import type { ProjectWithTasks } from "@/types/project";
import { ExportTasksRow } from "./export-tasks-row";
import { ImportTasksDialog } from "./import-tasks-dialog";

const mocks = vi.hoisted(() => ({ send: vi.fn(), download: vi.fn() }));
vi.mock("@/fetchers/task/import-tasks", () => ({ default: mocks.send }));
vi.mock("@/fetchers/task/export-tasks", () => ({ default: mocks.download }));
vi.mock("file-saver", () => ({ saveAs: vi.fn() }));
vi.mock("@/lib/toast", () => ({
  toast: {
    loading: vi.fn(() => "progress"),
    dismiss: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function openImport(
  read = async () => '{"tasks":[{"title":"Test","status":"planned"}]}',
) {
  const client = new QueryClient();
  client.setQueryData(["tasks", "p"], {});
  client.setQueryData(["tasks", "other"], {});
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <ImportTasksDialog open projectId="p" onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  );
  const drop = () =>
    fireEvent.drop(screen.getByText("settings:tasksImportExport.dropHint"), {
      dataTransfer: {
        files: [
          {
            type: "application/json",
            name: "tasks.json",
            text: read,
          },
        ],
      },
    });
  return { client, onOpenChange, drop };
}

it.each([
  [
    "read",
    async (): Promise<string> => {
      throw new Error("private filename");
    },
    "Error",
  ],
  ["parse", async (): Promise<string> => "private task data", "SyntaxError"],
] as const)(
  "identifies a file %s failure without logging imported data",
  async (stage, read, errorName) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { drop, onOpenChange } = openImport(read);
    drop();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "settings:tasksImportExport.importError",
      ),
    );
    expect(log).toHaveBeenCalledWith(
      "Task import failed",
      expect.objectContaining({ stage, errorName }),
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain("private");
    expect(mocks.send).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(toast.loading).not.toHaveBeenCalled();
  },
);

it("reports the import status and API code without logging the rejected task", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.send.mockRejectedValueOnce(
    new HttpError(422, "private task details", {
      code: "VALIDATION_ERROR",
      issues: [{ path: "tasks.0.title", message: "private title" }],
    }),
  );
  const { drop, onOpenChange } = openImport();
  drop();
  await waitFor(() => expect(toast.dismiss).toHaveBeenCalledWith("progress"));
  expect(log).toHaveBeenCalledWith(
    "Task import failed",
    expect.objectContaining({
      stage: "request",
      errorName: "HttpError",
      status: 422,
      code: "VALIDATION_ERROR",
    }),
  );
  expect(JSON.stringify(log.mock.calls)).not.toContain("private");
  expect(toast.error).toHaveBeenCalledWith(
    "settings:tasksImportExport.importError",
  );
  expect(onOpenChange).not.toHaveBeenCalled();
});

it("submits a dropped file once and refreshes the imported board", async () => {
  mocks.send.mockResolvedValue({ results: { successful: 1, failed: 0 } });
  const { client, drop } = openImport();
  drop();
  drop();
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  expect(mocks.send).toHaveBeenCalledOnce();
  expect(toast.dismiss).toHaveBeenCalledWith("progress");
  expect(client.getQueryState(["tasks", "p"])?.isInvalidated).toBe(true);
  expect(client.getQueryState(["tasks", "other"])?.isInvalidated).toBe(false);
});

it("keeps the import dialog open and avoids a success message if all rows fail", async () => {
  mocks.send.mockResolvedValue({ results: { successful: 0, failed: 1 } });
  const { onOpenChange, drop } = openImport();
  drop();
  await waitFor(() => expect(toast.error).toHaveBeenCalled());
  expect(onOpenChange).not.toHaveBeenCalledWith(false);
  expect(toast.success).not.toHaveBeenCalled();
  expect(toast.dismiss).toHaveBeenCalledWith("progress");
});

it("dismisses the correct loading notification after exporting", async () => {
  mocks.download.mockResolvedValue({ tasks: [] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ExportTasksRow project={{ id: "p", slug: "kan" } as ProjectWithTasks} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText("settings:tasksImportExport.export"));
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  expect(toast.dismiss).toHaveBeenCalledWith("progress");
});

it("releases the import after a failed request and keeps partial success visible on retry", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.send
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce({ results: { successful: 1, failed: 1 } });
  const { drop, onOpenChange } = openImport();
  drop();
  await waitFor(() => expect(toast.dismiss).toHaveBeenCalledWith("progress"));
  expect(log).toHaveBeenCalledWith(
    "Task import failed",
    expect.objectContaining({
      stage: "request",
      errorName: "Error",
    }),
  );
  expect(toast.success).not.toHaveBeenCalled();
  expect(onOpenChange).not.toHaveBeenCalled();
  drop();
  await waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
  expect(toast.error).toHaveBeenCalledWith(
    "settings:tasksImportExport.importPartialError",
  );
  expect(toast.dismiss).toHaveBeenCalledTimes(2);
});
