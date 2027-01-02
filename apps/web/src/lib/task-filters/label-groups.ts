export type FilterLabel = { id: string; name: string; color: string };

export const labelGroupKey = (label: FilterLabel) =>
  JSON.stringify([label.name, label.color.toLowerCase()]);

export function groupLabels(
  labels: FilterLabel[],
  selected: string[] | null | undefined,
) {
  const groupsByKey = new Map<string, FilterLabel>();
  const selectedIds = new Set(selected);
  const selectedKeys = new Set<string>();
  for (const label of labels) {
    const key = labelGroupKey(label);
    if (!groupsByKey.has(key)) groupsByKey.set(key, label);
    if (selectedIds.has(label.id)) selectedKeys.add(key);
  }

  // A selected copy can appear later than its group's first label.
  const selectedGroupIds: string[] = [];
  if (selectedKeys.size > 0) {
    for (const [key, group] of groupsByKey) {
      if (selectedKeys.has(key)) selectedGroupIds.push(group.id);
    }
  }
  return { groupsByKey, selectedGroupIds };
}

export function toggleLabelGroup(
  labels: FilterLabel[],
  group: FilterLabel,
  selected: string[] | null | undefined,
): string[] | null {
  const key = labelGroupKey(group);
  const groupIds = new Set(
    labels
      .filter((label) => labelGroupKey(label) === key)
      .map((label) => label.id),
  );
  const current = selected ?? [];
  const selectedIds = new Set(current);
  const next = current.some((id) => groupIds.has(id))
    ? current.filter((id) => !groupIds.has(id))
    : [...current, ...[...groupIds].filter((id) => !selectedIds.has(id))];
  return next.length > 0 ? next : null;
}

export function expandLabelFilter(
  labels: FilterLabel[],
  selected: string[] | null,
): string[] | null {
  if (!selected?.length) return selected;
  const selectedIds = new Set(selected);
  const selectedGroups = new Set(
    labels.filter((label) => selectedIds.has(label.id)).map(labelGroupKey),
  );
  for (const label of labels) {
    if (selectedGroups.has(labelGroupKey(label))) selectedIds.add(label.id);
  }
  return [...selectedIds];
}
