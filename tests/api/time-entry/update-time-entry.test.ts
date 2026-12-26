import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { where, set } = vi.hoisted(() => ({
  where: vi.fn(),
  set: vi.fn().mockReturnValue({
    where: () => ({ returning: async () => [{ id: "entry" }] }),
  }),
}));
vi.mock("../../../apps/api/src/database", () => ({
  default: {
    select: () => ({ from: () => ({ where }) }),
    update: () => ({ set }),
  },
}));

import updateTimeEntry from "../../../apps/api/src/time-entry/controllers/update-time-entry";

describe("updateTimeEntry", () => {
  const timeEntryId = "entry";
  const startTime = new Date("2026-08-10T10:15:00Z");
  const endTime = new Date("2026-08-10T11:00:00Z");

  beforeEach(() => {
    set.mockClear();
    where.mockResolvedValue([{ endTime }]);
  });

  it("recalculates seconds from the stored end when the start changes", async () => {
    await updateTimeEntry({ timeEntryId, startTime, description: "renamed" });
    expect(set).toHaveBeenCalledWith({
      startTime,
      endTime,
      duration: 2700,
      description: "renamed",
    });
  });

  it("rejects a start after the stored end", async () => {
    await expect(
      updateTimeEntry({
        timeEntryId,
        startTime: new Date("2026-08-10T12:00:00Z"),
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(set).not.toHaveBeenCalled();
  });

  it("rejects a supplied end before the new start", async () => {
    await expect(
      updateTimeEntry({
        timeEntryId,
        startTime,
        endTime: new Date("2026-08-10T10:00:00Z"),
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(set).not.toHaveBeenCalled();
  });

  it("keeps a running entry open when its start moves", async () => {
    where.mockResolvedValue([{ endTime: null }]);
    await updateTimeEntry({ timeEntryId, startTime });
    expect(set).toHaveBeenCalledWith({
      startTime,
      endTime: null,
      duration: null,
    });
  });
});
