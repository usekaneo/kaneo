type Selection = {
  selectedTaskIds: Set<string>;
  selectionAnchorId: string | null;
  isSelectMode: boolean;
};

// A pending bulk action can finish after the user has selected more tasks.
export function removeFromSelection(
  state: Selection,
  taskIds: readonly string[],
) {
  const selectedTaskIds = new Set(state.selectedTaskIds);
  for (const id of taskIds) selectedTaskIds.delete(id);
  if (selectedTaskIds.size === state.selectedTaskIds.size) return state;
  const anchor = state.selectionAnchorId;
  return {
    selectedTaskIds,
    isSelectMode: selectedTaskIds.size > 0,
    selectionAnchorId: anchor && taskIds.includes(anchor) ? null : anchor,
  };
}
