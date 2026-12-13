import useBacklogBulkSelectionStore from "@/store/backlog-bulk-selection";
import { useTaskActionShortcuts } from "@/components/project/task-view-keys/use-task-action-shortcuts";
import { BulkBar } from "./bulk-bar";

function BacklogBulkToolbar() {
  const { selectionTokens, clearSelection, removeFromSelection, selectAll } =
    useBacklogBulkSelectionStore();
  useTaskActionShortcuts(useBacklogBulkSelectionStore);
  return (
    <BulkBar
      variant="backlog"
      selectionTokens={selectionTokens}
      clearSelection={clearSelection}
      removeFromSelection={removeFromSelection}
      selectAll={selectAll}
      getFocusedTaskId={() =>
        useBacklogBulkSelectionStore.getState().focusedTaskId
      }
    />
  );
}

export default BacklogBulkToolbar;
