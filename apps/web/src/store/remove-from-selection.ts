export type SelectionTokens = ReadonlyMap<string, symbol>;

// Keep each token only while its task stays selected. Selecting the same ID
// again must not let an earlier request clear the new selection.
export function selectionWithIds(
  selectedTaskIds: Set<string>,
  previous?: SelectionTokens,
) {
  const selectionTokens = new Map<string, symbol>();
  const token = Symbol();
  for (const id of selectedTaskIds) {
    selectionTokens.set(id, previous?.get(id) ?? token);
  }
  return {
    selectedTaskIds,
    selectionTokens,
    isSelectMode: selectedTaskIds.size > 0,
  };
}

type Selection = {
  selectedTaskIds: Set<string>;
  selectionTokens: SelectionTokens;
  selectionAnchorId: string | null;
  isSelectMode: boolean;
};

export function removeFromSelection(
  state: Selection,
  submitted: SelectionTokens,
) {
  const ids = new Set(state.selectedTaskIds);
  let anchor = state.selectionAnchorId;
  for (const [id, token] of submitted) {
    if (state.selectionTokens.get(id) !== token) continue;
    ids.delete(id);
    if (anchor === id) anchor = null;
  }
  if (ids.size === state.selectedTaskIds.size) return state;
  return {
    ...selectionWithIds(ids, state.selectionTokens),
    selectionAnchorId: anchor,
  };
}
