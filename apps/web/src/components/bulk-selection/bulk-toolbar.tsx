import { useStore } from "zustand";
import useBulkSelectionStore, {
  useBacklogBulkSelectionStore,
} from "@/store/bulk-selection";
import { useTaskActionShortcuts } from "@/components/project/task-view-keys/use-task-action-shortcuts";
import { BulkBar } from "./bulk-bar";

function BulkToolbar({ variant = "board" }: { variant?: "board" | "backlog" }) {
  const store =
    variant === "backlog"
      ? useBacklogBulkSelectionStore
      : useBulkSelectionStore;
  const selectionTokens = useStore(store, (state) => state.selectionTokens);
  const { clearSelection, removeFromSelection, selectAll } = store.getState();
  useTaskActionShortcuts(store);
  return (
    <BulkBar
      variant={variant}
      selectionTokens={selectionTokens}
      clearSelection={clearSelection}
      removeFromSelection={removeFromSelection}
      selectAll={selectAll}
      getFocusedTaskId={() => store.getState().focusedTaskId}
    />
  );
}

export default BulkToolbar;
