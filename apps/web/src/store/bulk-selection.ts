import { create } from "zustand";
import {
  type SelectionTokens,
  removeFromSelection,
  selectionWithIds,
} from "./remove-from-selection";

interface BulkSelectionState {
  selectedTaskIds: Set<string>;
  selectionTokens: SelectionTokens;
  isSelectMode: boolean;
  availableTaskIds: string[];
  selectionAnchorId: string | null;
  focusedTaskId: string | null;
  focusedTaskRowId: string | null;
  /** Views without bulk actions turn selection off so nothing is selected invisibly. */
  selectionEnabled: boolean;

  setSelectionEnabled: (enabled: boolean) => void;
  selectTask: (taskId: string) => void;
  deselectTask: (taskId: string) => void;
  toggleSelection: (taskId: string) => void;
  setSelectionAnchor: (taskId: string) => void;
  selectRange: (taskId: string) => void;
  clearSelection: () => void;
  removeFromSelection: (submitted: SelectionTokens) => void;
  selectAll: () => void;
  selectTasks: (taskIds: string[]) => void;
  setAvailableTasks: (taskIds: string[]) => void;
  setFocusedTask: (taskId: string | null, rowId?: string | null) => void;
  clearFocus: () => void;
}

function createBulkSelectionStore() {
  return create<BulkSelectionState>((set, get) => ({
    ...selectionWithIds(new Set()),
    availableTaskIds: [],
    selectionAnchorId: null,
    focusedTaskId: null,
    focusedTaskRowId: null,
    selectionEnabled: true,

    setSelectionEnabled: (enabled: boolean) =>
      set(
        enabled
          ? { selectionEnabled: true }
          : {
              selectionEnabled: false,
              selectionAnchorId: null,
              ...selectionWithIds(new Set()),
            },
      ),

    selectTask: (taskId: string) =>
      set((state) => {
        if (!state.selectionEnabled) return state;
        return {
          ...selectionWithIds(
            new Set([...state.selectedTaskIds, taskId]),
            state.selectionTokens,
          ),
          selectionAnchorId: taskId,
        };
      }),

    deselectTask: (taskId: string) =>
      set((state) => {
        if (!state.selectionEnabled) return state;
        const newSet = new Set(state.selectedTaskIds);
        newSet.delete(taskId);
        return {
          ...selectionWithIds(newSet, state.selectionTokens),
          selectionAnchorId: taskId,
        };
      }),

    toggleSelection: (taskId: string) => {
      const { selectedTaskIds } = get();
      if (selectedTaskIds.has(taskId)) {
        get().deselectTask(taskId);
      } else {
        get().selectTask(taskId);
      }
    },

    setSelectionAnchor: (taskId) =>
      set((state) =>
        state.selectionEnabled ? { selectionAnchorId: taskId } : state,
      ),

    selectRange: (taskId: string) =>
      set((state) => {
        if (!state.selectionEnabled) return state;
        const end = state.availableTaskIds.indexOf(taskId);
        const start = state.availableTaskIds.indexOf(
          state.selectionAnchorId ?? "",
        );
        const range =
          start < 0 || end < 0
            ? [taskId]
            : state.availableTaskIds.slice(
                Math.min(start, end),
                Math.max(start, end) + 1,
              );
        return {
          ...selectionWithIds(
            new Set([...state.selectedTaskIds, ...range]),
            state.selectionTokens,
          ),
          selectionAnchorId:
            start < 0 || end < 0 ? taskId : state.selectionAnchorId,
        };
      }),

    removeFromSelection: (submitted) =>
      set((state) => removeFromSelection(state, submitted)),

    clearSelection: () =>
      set({
        ...selectionWithIds(new Set()),
        selectionAnchorId: null,
      }),

    selectAll: () =>
      set((state) => {
        if (!state.selectionEnabled) return state;
        return {
          ...selectionWithIds(
            new Set(state.availableTaskIds),
            state.selectionTokens,
          ),
          selectionAnchorId: null,
        };
      }),

    selectTasks: (taskIds: string[]) =>
      set((state) => {
        if (!state.selectionEnabled) return state;
        return selectionWithIds(
          new Set([...state.selectedTaskIds, ...taskIds]),
          state.selectionTokens,
        );
      }),

    setAvailableTasks: (taskIds: string[]) =>
      set((state) => ({
        availableTaskIds: taskIds,
        selectionAnchorId: taskIds.includes(state.selectionAnchorId ?? "")
          ? state.selectionAnchorId
          : null,
      })),

    setFocusedTask: (taskId, rowId = null) =>
      set({ focusedTaskId: taskId, focusedTaskRowId: rowId }),

    clearFocus: () => set({ focusedTaskId: null, focusedTaskRowId: null }),
  }));
}

const useBulkSelectionStore = createBulkSelectionStore();
export const useBacklogBulkSelectionStore = createBulkSelectionStore();

export default useBulkSelectionStore;
