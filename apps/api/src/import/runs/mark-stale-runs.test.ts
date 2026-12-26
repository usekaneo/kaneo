import { expect, it, vi } from "vite-plus/test";
import { markStaleRuns } from "./mark-stale-runs";
import type { ImportRunRow } from "./to-import-run-response";

const mocks = vi.hoisted(() => ({ where: vi.fn(), logImportError: vi.fn() }));

vi.mock("../../database", () => ({
  default: {
    update: () => ({ set: () => ({ where: mocks.where }) }),
  },
}));

vi.mock("../log-import-error", () => ({
  logImportError: mocks.logImportError,
}));

it("logs a failed stale repair without writing fresh runs or failing the read", async () => {
  const now = new Date("2026-10-01T10:10:00.000Z");
  const stale: ImportRunRow = {
    id: "stale",
    workspaceId: "workspace-1",
    userId: "user-1",
    source: "planka",
    status: "running",
    includeComments: true,
    message: null,
    projects: [],
    error: null,
    heartbeatAt: new Date("2026-10-01T10:00:00.000Z"),
    createdAt: new Date("2026-10-01T09:59:00.000Z"),
    finishedAt: null,
  };
  const error = new Error("connection reset");
  mocks.where.mockRejectedValueOnce(error);

  await markStaleRuns(
    [{ ...stale, id: "fresh", heartbeatAt: now }, stale],
    now,
  );

  expect(mocks.where).toHaveBeenCalledOnce();
  expect(mocks.logImportError).toHaveBeenCalledWith(
    "Failed to mark a stale import run",
    "stale",
    error,
  );
});
