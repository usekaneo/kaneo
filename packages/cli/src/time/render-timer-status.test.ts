import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { renderTimerStatus } from "./render-timer-status.js";

const ui = makeUi(plainCapabilities);

describe("renderTimerStatus", () => {
  it("shows the running timer with elapsed time and note", () => {
    const startedAt = new Date(2026, 9, 8, 9, 5).toISOString();
    expect(
      renderTimerStatus(ui, {
        label: "KAN-12",
        url: "https://kaneo.test/t",
        title: "Fix login redirect",
        startedAt,
        elapsedSeconds: 5100,
        note: "Pairing",
      })[2],
    ).toContain("1h 25m since 09:05 · Pairing");
  });
});
