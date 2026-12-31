type WorkflowColumn = { slug: string; isFinal: boolean };

export function selectableTaskColumns<T extends WorkflowColumn>(
  columns: T[] = [],
) {
  const counts = new Map<string, number>();
  for (const column of columns) {
    counts.set(column.slug, (counts.get(column.slug) ?? 0) + 1);
  }
  // The API addresses columns by slug. Virtual statuses and duplicate legacy
  // slugs cannot identify a board column.
  return columns.filter(
    ({ slug }) =>
      slug?.trim() &&
      slug !== "planned" &&
      slug !== "archived" &&
      counts.get(slug) === 1,
  );
}

export function getInitialTaskColumn<T extends WorkflowColumn>(
  columns: T[] | undefined,
) {
  return selectableTaskColumns(columns).find((column) => !column.isFinal);
}
