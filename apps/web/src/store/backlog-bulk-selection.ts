import { create } from "zustand";
import {
  type SelectionTokens,
  removeFromSelection,
  selectionWithIds,
} from "./remove-from-selection";

interface BacklogBulkSelectionState {
  selectedTaskIds: Set<string>;
  selectionTokens: SelectionTokens;
  isSelectMode: boolean;
  availableTaskIds: string[];
  selectionAnchorId: string | null;
  focusedTaskId: string | null;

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
  getSelectedCount: () => number;
  isSelected: (taskId: string) => boolean;
  setFocusedTask: (taskId: string | null) => void;
  clearFocus: () => void;
}

const useBacklogBulkSelectionStore = create<BacklogBulkSelectionState>(
  (set, get) => ({
    ...selectionWithIds(new Set()),
    availableTaskIds: [],
    selectionAnchorId: null,
    focusedTaskId: null,

    selectTask: (taskId: string) =>
      set((state) => ({
        ...selectionWithIds(
          new Set([...state.selectedTaskIds, taskId]),
          state.selectionTokens,
        ),
        selectionAnchorId: taskId,
      })),

    deselectTask: (taskId: string) =>
      set((state) => {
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

    setSelectionAnchor: (taskId: string) => set({ selectionAnchorId: taskId }),

    selectRange: (taskId: string) =>
      set((state) => {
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
      set((state) => ({
        ...selectionWithIds(
          new Set(state.availableTaskIds),
          state.selectionTokens,
        ),
        selectionAnchorId: null,
      })),

    selectTasks: (taskIds: string[]) =>
      set((state) => ({
        ...selectionWithIds(
          new Set([...state.selectedTaskIds, ...taskIds]),
          state.selectionTokens,
        ),
      })),

    setAvailableTasks: (taskIds: string[]) =>
      set((state) => ({
        availableTaskIds: taskIds,
        selectionAnchorId: taskIds.includes(state.selectionAnchorId ?? "")
          ? state.selectionAnchorId
          : null,
      })),

    getSelectedCount: () => {
      const { selectedTaskIds } = get();
      return selectedTaskIds.size;
    },

    isSelected: (taskId: string) => {
      const { selectedTaskIds } = get();
      return selectedTaskIds.has(taskId);
    },

    setFocusedTask: (taskId: string | null) =>
      set(() => ({
        focusedTaskId: taskId,
      })),

    clearFocus: () =>
      set(() => ({
        focusedTaskId: null,
      })),
  }),
);

export default useBacklogBulkSelectionStore;
