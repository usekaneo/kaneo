import type { SelectionTokens } from "@/store/remove-from-selection";

export type TaskSelectionStore = {
  getState: () => {
    focusedTaskId: string | null;
    focusedTaskRowId?: string | null;
    selectedTaskIds: Set<string>;
    selectionTokens: SelectionTokens;
    setFocusedTask: (taskId: string | null, rowId?: string | null) => void;
    toggleSelection: (taskId: string) => void;
    selectTasks: (taskIds: string[]) => void;
    removeFromSelection: (submitted: SelectionTokens) => void;
  };
};
