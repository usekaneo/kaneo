import { describe, expect, it } from "vite-plus/test";
import { takenViewKeys } from "./plugin-view-keys";
import { selectViewShortcuts } from "./select-view-shortcuts";

const view = (pluginId: string, viewId: string, shortcut?: unknown) => ({
  pluginId,
  viewId,
  title: viewId,
  shortcut,
});

describe("selectViewShortcuts", () => {
  it("reserves core bindings and gives the first plugin the normalized key", () => {
    const reserved = takenViewKeys([
      { keys: ["v b", "g g", "mod+v g"], category: "views" },
    ]);
    const views = [
      view("board-clone", "board", "b"),
      view("gantt", "timeline", " G "),
      view("other-gantt", "timeline", "g"),
    ];

    expect(selectViewShortcuts(views, reserved)).toEqual([
      { pluginId: "gantt", viewId: "timeline", title: "timeline", key: "g" },
    ]);
  });

  it("ignores unusable shortcuts", () => {
    expect(
      selectViewShortcuts(
        [view("c", "x", "gg"), view("d", "x", "?"), view("e", "x", 7)],
        [],
      ),
    ).toEqual([]);
  });
});
