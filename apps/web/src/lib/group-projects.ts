type GroupLike = { id: string };

// Selects need a non-empty value for the `null` (no group) option; group ids are
// generated ids, so this cannot collide with one.
export const NO_GROUP_SELECT_VALUE = "__none__";

type ProjectLike = { id: string; groupId?: string | null };

export type ProjectGroupSection<T extends ProjectLike, G extends GroupLike> = {
  group: G;
  projects: T[];
};

// Splits the ordered project list into group sections, in group order, plus
// the projects that belong to no group. Projects pointing at a group that is
// no longer in the list (stale cache) fall back to the ungrouped list rather
// than disappearing from the sidebar.
export function groupProjectsByGroup<
  T extends ProjectLike,
  G extends GroupLike,
>(projects: T[] | undefined, groups: G[] | undefined) {
  const groupList = groups ?? [];
  const sections: ProjectGroupSection<T, G>[] = groupList.map((group) => ({
    group,
    projects: [],
  }));
  const sectionsById = new Map(
    sections.map((section) => [section.group.id, section]),
  );
  const ungrouped: T[] = [];

  for (const project of projects ?? []) {
    const section = project.groupId
      ? sectionsById.get(project.groupId)
      : undefined;

    if (section) {
      section.projects.push(project);
    } else {
      ungrouped.push(project);
    }
  }

  return { sections, ungrouped };
}

// The order the sidebar and the projects page render projects in: each group's
// projects first, in group order, then the ungrouped ones.
export function flattenProjectSections<
  T extends ProjectLike,
  G extends GroupLike,
>({
  sections,
  ungrouped,
}: {
  sections: ProjectGroupSection<T, G>[];
  ungrouped: T[];
}) {
  return [...sections.flatMap((section) => section.projects), ...ungrouped];
}
