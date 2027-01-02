export type AssigneeChange =
  | { add: string }
  | { remove: string }
  | { replace: string[] }
  /** The value a client that knows a single assignee sends. */
  | { single: string | null };

export function normalizeAssigneeIds(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
}

export function nextAssigneeIds(
  current: string[],
  change: AssigneeChange,
): string[] {
  if ("add" in change) return normalizeAssigneeIds([...current, change.add]);
  if ("remove" in change) return current.filter((id) => id !== change.remove);
  if ("replace" in change) return normalizeAssigneeIds(change.replace);
  const single = change.single?.trim() || null;
  // Sending back the assignee it read must not remove people it cannot see.
  if (single === (current[0] ?? null)) return current;
  return single ? [single] : [];
}
