import useBulkSelectionStore from "@/store/bulk-selection";
import { useTaskActionShortcuts } from "@/components/project/task-view-keys/use-task-action-shortcuts";
import { BulkBar } from "./bulk-bar";

function BulkToolbar() {
  const { selectionTokens, clearSelection, removeFromSelection, selectAll } =
    useBulkSelectionStore();
  useTaskActionShortcuts(useBulkSelectionStore);
  return (
    <BulkBar
      variant="board"
      selectionTokens={selectionTokens}
      clearSelection={clearSelection}
      removeFromSelection={removeFromSelection}
      selectAll={selectAll}
      getFocusedTaskId={() => useBulkSelectionStore.getState().focusedTaskId}
    />
  );
}

export default BulkToolbar;
