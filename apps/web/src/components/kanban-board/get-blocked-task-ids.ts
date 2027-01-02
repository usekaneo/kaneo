import type { ProjectWithTasks } from "@/types/project";

type Relation = {
  sourceTaskId: string;
  targetTaskId: string;
  relationType: string;
};

export function getBlockedTaskIds(
  relations: Relation[],
  project: ProjectWithTasks,
): Set<string> {
  const unfinished = new Set(
    [
      ...project.columns.flatMap((column) =>
        column.isFinal ? [] : column.tasks,
      ),
      ...project.plannedTasks,
    ].map((task) => task.id),
  );

  return new Set(
    relations
      .filter(
        (relation) =>
          relation.relationType === "blocks" &&
          unfinished.has(relation.sourceTaskId) &&
          unfinished.has(relation.targetTaskId),
      )
      .map((relation) => relation.targetTaskId),
  );
}
