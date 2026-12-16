import type { QuickAssigneeMember } from "@/components/project/task-filters/quick-assignee-bar";
import { UNASSIGNED_ASSIGNEE_ID } from "@/lib/task-filters/unassigned-assignee";
import type { ProjectWithTasks } from "@/types/project";

export type AssigneeSwimlane = {
  id: string;
  name: string;
  image: string | null;
  isUnassigned: boolean;
  totalCount: number;
  columns: ProjectWithTasks["columns"];
};

type GroupColumnsByAssigneeInput = {
  columns: ProjectWithTasks["columns"];
  members: QuickAssigneeMember[];
  unassignedLabel: string;
  unknownLabel: string;
  selectedAssignees?: string[] | null;
  isAssigneeNegated?: boolean;
};

export function groupColumnsByAssignee({
  columns,
  members,
  unassignedLabel,
  unknownLabel,
  selectedAssignees,
  isAssigneeNegated = false,
}: GroupColumnsByAssigneeInput): AssigneeSwimlane[] {
  const memberMap = new Map<
    string,
    { name: string; image: string | null; isMember: boolean }
  >();

  for (const member of members) {
    memberMap.set(member.userId, {
      name: member.user?.name || unknownLabel,
      image: member.user?.image ?? null,
      isMember: true,
    });
  }

  const tasksByLaneAndColumn = new Map<
    string,
    Map<string, ProjectWithTasks["columns"][number]["tasks"]>
  >();

  const ensureLane = (laneId: string) => {
    let colMap = tasksByLaneAndColumn.get(laneId);
    if (!colMap) {
      colMap = new Map();
      tasksByLaneAndColumn.set(laneId, colMap);
    }
    return colMap;
  };

  for (const member of members) {
    ensureLane(member.userId);
  }
  ensureLane(UNASSIGNED_ASSIGNEE_ID);

  for (const column of columns) {
    for (const task of column.tasks) {
      const laneId = task.userId || UNASSIGNED_ASSIGNEE_ID;
      if (!memberMap.has(laneId) && laneId !== UNASSIGNED_ASSIGNEE_ID) {
        memberMap.set(laneId, {
          name: task.assigneeName || unknownLabel,
          image: task.assigneeImage ?? null,
          isMember: false,
        });
      }
      const colMap = ensureLane(laneId);
      const list = colMap.get(column.id) ?? [];
      list.push(task);
      colMap.set(column.id, list);
    }
  }

  const selectedSet =
    selectedAssignees && selectedAssignees.length > 0
      ? new Set(selectedAssignees)
      : null;

  const isLaneIncluded = (laneId: string, totalCount: number) => {
    if (!selectedSet) return true;
    const matches = selectedSet.has(laneId);
    if (isAssigneeNegated) {
      return !matches || totalCount > 0;
    }
    return matches;
  };

  const buildLane = (laneId: string): AssigneeSwimlane => {
    const colMap = tasksByLaneAndColumn.get(laneId);
    let totalCount = 0;
    const laneColumns = columns.map((column) => {
      const tasks = colMap?.get(column.id) ?? [];
      totalCount += tasks.length;
      return {
        ...column,
        tasks,
      };
    });

    if (laneId === UNASSIGNED_ASSIGNEE_ID) {
      return {
        id: laneId,
        name: unassignedLabel,
        image: null,
        isUnassigned: true,
        totalCount,
        columns: laneColumns,
      };
    }

    const info = memberMap.get(laneId);
    return {
      id: laneId,
      name: info?.name ?? unknownLabel,
      image: info?.image ?? null,
      isUnassigned: false,
      totalCount,
      columns: laneColumns,
    };
  };

  const memberLanes = [...memberMap.keys()]
    .map(buildLane)
    .filter((lane) => isLaneIncluded(lane.id, lane.totalCount))
    .sort((a, b) => {
      const aHasTasks = a.totalCount > 0 ? 0 : 1;
      const bHasTasks = b.totalCount > 0 ? 0 : 1;
      if (aHasTasks !== bHasTasks) return aHasTasks - bHasTasks;
      return a.name.localeCompare(b.name);
    });

  const unassignedLane = buildLane(UNASSIGNED_ASSIGNEE_ID);
  if (
    isLaneIncluded(unassignedLane.id, unassignedLane.totalCount) &&
    (!isAssigneeNegated || !selectedSet?.has(UNASSIGNED_ASSIGNEE_ID))
  ) {
    memberLanes.push(unassignedLane);
  }

  return memberLanes;
}
