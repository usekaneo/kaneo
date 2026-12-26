import { beforeEach, describe, expect, it } from "vite-plus/test";
import useBulkSelectionStore, {
  useBacklogBulkSelectionStore,
} from "./bulk-selection";

const stores = [
  ["board and list", useBulkSelectionStore],
  ["backlog", useBacklogBulkSelectionStore],
] as const;

describe.each(stores)("%s range selection", (_name, store) => {
  beforeEach(() => {
    store.setState(store.getInitialState());
    store.getState().setAvailableTasks(["a", "b", "c", "d", "e"]);
  });

  it("selects an inclusive range in either direction and keeps other selections", () => {
    store.getState().toggleSelection("a");
    store.getState().toggleSelection("d");
    store.getState().selectRange("b");
    expect([...store.getState().selectedTaskIds]).toEqual(["a", "d", "b", "c"]);

    store.getState().selectRange("e");
    expect(store.getState().selectedTaskIds).toEqual(
      new Set(["a", "b", "c", "d", "e"]),
    );
    expect(store.getState().selectionAnchorId).toBe("d");
  });

  it("uses a plain clicked task as the anchor and falls back to the clicked task when the anchor disappears", () => {
    store.getState().setSelectionAnchor("b");
    store.getState().selectRange("d");
    expect(store.getState().selectedTaskIds).toEqual(new Set(["b", "c", "d"]));

    store.getState().clearSelection();
    store.getState().setSelectionAnchor("b");
    store.getState().setAvailableTasks(["d", "e"]);
    store.getState().selectRange("e");
    expect(store.getState().selectedTaskIds).toEqual(new Set(["e"]));
    expect(store.getState().selectionAnchorId).toBe("e");
  });

  it("follows the current visible order after filtering or reordering", () => {
    store.getState().toggleSelection("a");
    store.getState().setAvailableTasks(["e", "a", "d", "c"]);
    store.getState().selectRange("c");
    expect(store.getState().selectedTaskIds).toEqual(new Set(["a", "d", "c"]));
    expect(store.getState().selectionAnchorId).toBe("a");
  });

  it("removes completed targets without losing the new range anchor", () => {
    store.getState().selectTask("a");
    const submitted = store.getState().selectionTokens;
    store.getState().selectTask("c");
    store.getState().removeFromSelection(submitted);
    expect(store.getState().selectionAnchorId).toBe("c");
    store.getState().selectRange("e");
    expect(store.getState().selectedTaskIds).toEqual(new Set(["c", "d", "e"]));
    expect(store.getState().isSelectMode).toBe(true);

    store.getState().removeFromSelection(store.getState().selectionTokens);
    expect(store.getState().selectionAnchorId).toBeNull();
    expect(store.getState().isSelectMode).toBe(false);
  });

  it("preserves reselected targets and their range anchor across overlapping requests", () => {
    const { selectTask, selectRange, deselectTask, removeFromSelection } =
      store.getState();
    selectTask("a");
    selectRange("b");
    const first = store.getState().selectionTokens;
    deselectTask("a");
    selectTask("a");
    const second = store.getState().selectionTokens;
    removeFromSelection(first);

    expect(store.getState().selectedTaskIds).toEqual(new Set(["a"]));
    expect(store.getState().selectionAnchorId).toBe("a");
    selectRange("c");
    removeFromSelection(second);
    expect(store.getState().selectedTaskIds).toEqual(new Set(["b", "c"]));
    expect(store.getState().selectionAnchorId).toBeNull();
    expect(store.getState().selectionTokens.size).toBe(2);
  });

  it("keeps a fresh select-all after clearing the original selection", () => {
    store.getState().selectAll();
    const submitted = store.getState().selectionTokens;
    store.getState().clearSelection();
    store.getState().selectAll();
    store.getState().removeFromSelection(submitted);
    expect(store.getState().selectedTaskIds).toEqual(
      new Set(["a", "b", "c", "d", "e"]),
    );
  });

  it("clears the anchor with the selection", () => {
    store.getState().toggleSelection("b");
    store.getState().clearSelection();
    store.getState().selectRange("d");
    expect(store.getState().selectedTaskIds).toEqual(new Set(["d"]));
  });
});

describe("board selection switch", () => {
  beforeEach(() => {
    useBulkSelectionStore.setState(useBulkSelectionStore.getInitialState());
    useBulkSelectionStore.getState().setAvailableTasks(["a", "b", "c"]);
  });

  it("keeps backlog selections independent from the board", () => {
    useBacklogBulkSelectionStore.setState(
      useBacklogBulkSelectionStore.getInitialState(),
    );
    useBulkSelectionStore.getState().selectTask("a");
    useBacklogBulkSelectionStore.getState().selectTask("b");
    useBulkSelectionStore.getState().setSelectionEnabled(false);
    expect([
      ...useBacklogBulkSelectionStore.getState().selectedTaskIds,
    ]).toEqual(["b"]);
  });

  it("forgets range anchors while selection is disabled", () => {
    const store = useBulkSelectionStore.getState();
    store.selectTask("a");
    store.setSelectionEnabled(false);
    store.setSelectionAnchor("b");
    store.setSelectionEnabled(true);
    store.selectRange("c");
    expect([...useBulkSelectionStore.getState().selectedTaskIds]).toEqual([
      "c",
    ]);
  });

  it("ignores every way of selecting while switched off", () => {
    const store = useBulkSelectionStore.getState();
    store.toggleSelection("a");
    store.setSelectionEnabled(false);
    expect(useBulkSelectionStore.getState().selectedTaskIds.size).toBe(0);

    store.toggleSelection("b");
    store.selectRange("c");
    store.selectTasks(["a", "b"]);
    store.selectAll();
    expect(useBulkSelectionStore.getState().selectedTaskIds.size).toBe(0);
    expect(useBulkSelectionStore.getState().isSelectMode).toBe(false);

    store.setSelectionEnabled(true);
    store.toggleSelection("b");
    expect([...useBulkSelectionStore.getState().selectedTaskIds]).toEqual([
      "b",
    ]);
  });
});
