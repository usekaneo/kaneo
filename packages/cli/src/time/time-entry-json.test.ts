import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { renderTimeEntries } from "./render-time-entries.js";
import { toTimeEntryJson } from "./time-entry-json.js";

const now = new Date("2026-10-08T12:00:00.000Z");
const finished = {
  id: "a0b1c2d3e4f5g6h7i8j9k0l1",
  taskId: "t1",
  userId: "u1",
  userName: "Ada Lovelace",
  description:
    "Pairing on the device flow and reviewing the mobile implementation",
  startTime: "2026-10-08T09:00:00.000Z",
  endTime: "2026-10-08T10:30:00.000Z",
  duration: 4500,
};
const running = {
  id: "m2n3o4p5q6r7s8t9u0v1w2x3",
  taskId: "t1",
  userId: "u1",
  description: "",
  startTime: "2026-10-08T11:00:00.000Z",
  endTime: null,
  duration: null,
};

describe("toTimeEntryJson", () => {
  it("uses the stored duration for a finished entry", () => {
    expect(toTimeEntryJson(finished, "KAN-12", now)).toEqual({
      id: finished.id,
      taskId: "t1",
      ticketId: "KAN-12",
      user: { id: "u1", name: "Ada Lovelace" },
      startedAt: "2026-10-08T09:00:00.000Z",
      endedAt: "2026-10-08T10:30:00.000Z",
      durationSeconds: 4500,
      note: finished.description,
      running: false,
    });
  });

  it("clamps a future timer to zero and uses the fallback user name", () => {
    const earlier = new Date("2026-10-08T10:59:30.000Z");
    expect(
      toTimeEntryJson(running, null, earlier, "Ada Lovelace"),
    ).toMatchObject({
      running: true,
      durationSeconds: 0,
      note: null,
      user: { id: "u1", name: "Ada Lovelace" },
    });
  });

  it("derives elapsed seconds for an old entry without a duration or user", () => {
    const old = { ...finished, userId: null, userName: null, duration: null };
    expect(toTimeEntryJson(old, "KAN-12", now)).toMatchObject({
      user: null,
      durationSeconds: 5400,
    });
  });
});

describe("renderTimeEntries", () => {
  const view = {
    label: "KAN-12",
    url: "https://kaneo.test/t12",
    title: "Fix login redirect",
    now,
    entries: [
      toTimeEntryJson(finished, "KAN-12", now),
      toTimeEntryJson(running, "KAN-12", now, "Ada Lovelace"),
    ],
  };

  it("totals finished and elapsed time and truncates notes before IDs", () => {
    const lines = renderTimeEntries(makeUi(plainCapabilities), view);
    expect(lines[3]).toContain("1h 15m  Ada Lovelace");
    expect(lines[3]).toMatch(/…\s+\S+$/u);
    expect(lines[4]).toContain("● 1h");
    expect(lines[6]).toContain("Total 2h 15m");
  });

  it("keeps both IDs readable on a narrow terminal", () => {
    const ui = makeUi({ ...plainCapabilities, columns: 60 });
    const lines = renderTimeEntries(ui, view);
    expect(lines[3]).toContain(finished.id);
    expect(lines[4]).toContain(running.id);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(60);
  });
});
