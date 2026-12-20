import { i18n } from "@/lib/i18n";
import type { BoardData, BoardTask, WorkspaceMember } from "@/lib/api/types";
import { isOverdue } from "@/lib/format";
import { STATUS_ARCHIVED, STATUS_PLANNED } from "@/lib/style";

export const UNASSIGNED = "__unassigned__";

export type BoardFilters = {
  query: string;
  assignees: string[];
  priorities: string[];
  labels: string[];
  overdueOnly: boolean;
};

export const emptyFilters: BoardFilters = {
  query: "",
  assignees: [],
  priorities: [],
  labels: [],
  overdueOnly: false,
};

export function filterCount(f: BoardFilters) {
  return (
    f.assignees.length +
    f.priorities.length +
    f.labels.length +
    (f.overdueOnly ? 1 : 0)
  );
}

export function matches(
  f: BoardFilters,
  task: BoardTask,
  isFinal = false,
): boolean {
  const q = f.query.trim();
  if (q) {
    const inTitle = task.title.toLowerCase().includes(q.toLowerCase());
    const inNumber =
      String(task.number ?? "") ===
      q.replace(/^#/, "").replace(/^[A-Za-z]+-/, "");
    if (!inTitle && !inNumber) return false;
  }
  if (f.assignees.length) {
    const key = task.assigneeId ?? task.userId ?? UNASSIGNED;
    if (!f.assignees.includes(key)) return false;
  }
  if (
    f.priorities.length &&
    !f.priorities.includes(task.priority ?? "no-priority")
  )
    return false;
  if (
    f.labels.length &&
    !(task.labels ?? []).some((l) => f.labels.includes(l.name))
  )
    return false;
  if (f.overdueOnly && (isFinal || !isOverdue(task.dueDate))) return false;
  return true;
}

/** One swipeable page of the board: a workflow column, or the virtual planned/archived lists. */
export type Lane = {
  status: string;
  name: string;
  icon?: string | null;
  isFinal: boolean;
  tasks: BoardTask[];
  total: number;
};

export function lanes(
  data: BoardData,
  f: BoardFilters,
  planned: boolean,
  archived: boolean,
): Lane[] {
  const cols = data.columns ?? [];
  const out: Lane[] = [];
  if (planned)
    out.push({
      status: STATUS_PLANNED,
      name: i18n.t("mobile:board.planned"),
      isFinal: false,
      tasks: data.plannedTasks.filter((t) => matches(f, t)),
      total: data.plannedTasks.length,
    });
  cols.forEach((col) => {
    const tasks = col.tasks ?? [];
    out.push({
      status: col.slug,
      name: col.name,
      icon: col.icon,
      isFinal: !!col.isFinal,
      tasks: tasks.filter((t) => matches(f, t, !!col.isFinal)),
      total: tasks.length,
    });
  });
  if (archived)
    out.push({
      status: STATUS_ARCHIVED,
      name: i18n.t("mobile:board.archived"),
      isFinal: false,
      tasks: data.archivedTasks.filter((t) => matches(f, t)),
      total: data.archivedTasks.length,
    });
  return out;
}

export type AssigneeLane = {
  id: string;
  name: string;
  image?: string | null;
  isUnassigned: boolean;
  total: number;
  statuses: Lane[];
};

export function assigneeTaskCounts(lanes: Lane[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const lane of lanes) {
    for (const task of lane.tasks) {
      const key = task.assigneeId ?? task.userId ?? UNASSIGNED;
      counts[key] = (counts[key] ?? 0) + 1;
    }
  }
  return counts;
}

/** Group visible status lanes by assignee (and Unassigned), keeping the same status columns in each lane. */
export function assigneeLanes(
  statusLanes: Lane[],
  members: WorkspaceMember[],
  selectedAssignees: string[] = [],
): AssigneeLane[] {
  const memberById = new Map<string, { name: string; image?: string | null }>();
  for (const m of members) {
    memberById.set(m.id, { name: m.name, image: m.image });
  }

  const bucket = new Map<string, Map<string, BoardTask[]>>();
  const ensure = (id: string) => {
    let map = bucket.get(id);
    if (!map) {
      map = new Map();
      bucket.set(id, map);
    }
    return map;
  };

  for (const m of members) ensure(m.id);
  ensure(UNASSIGNED);

  for (const lane of statusLanes) {
    for (const task of lane.tasks) {
      const key = task.assigneeId ?? task.userId ?? UNASSIGNED;
      if (key !== UNASSIGNED && !memberById.has(key)) {
        memberById.set(key, {
          name: task.assigneeName ?? i18n.t("mobile:board.assignee"),
          image: task.assigneeImage,
        });
      }
      const statusMap = ensure(key);
      const list = statusMap.get(lane.status) ?? [];
      list.push(task);
      statusMap.set(lane.status, list);
    }
  }

  const filterSet =
    selectedAssignees.length > 0 ? new Set(selectedAssignees) : null;

  const build = (id: string): AssigneeLane => {
    const statusMap = bucket.get(id);
    let total = 0;
    const statuses = statusLanes.map((lane) => {
      const tasks = statusMap?.get(lane.status) ?? [];
      total += tasks.length;
      return { ...lane, tasks };
    });
    if (id === UNASSIGNED) {
      return {
        id,
        name: i18n.t("mobile:board.unassigned"),
        image: null,
        isUnassigned: true,
        total,
        statuses,
      };
    }
    const info = memberById.get(id);
    return {
      id,
      name: info?.name ?? i18n.t("mobile:board.assignee"),
      image: info?.image,
      isUnassigned: false,
      total,
      statuses,
    };
  };

  const memberLanes = [...memberById.keys()]
    .map(build)
    .filter((lane) => !filterSet || filterSet.has(lane.id))
    .sort((a, b) => {
      const aHas = a.total > 0 ? 0 : 1;
      const bHas = b.total > 0 ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return a.name.localeCompare(b.name);
    });

  const unassigned = build(UNASSIGNED);
  if (!filterSet || filterSet.has(UNASSIGNED)) {
    memberLanes.push(unassigned);
  }

  return memberLanes;
}

/**
 * A position after every task in `status`. The status endpoint keeps a moved task's old position,
 * which can drop it anywhere in the new column, so moves go through reorder with this instead.
 */
export function endPosition(data: BoardData, status: string): number {
  const tasks =
    status === STATUS_PLANNED
      ? data.plannedTasks
      : status === STATUS_ARCHIVED
        ? data.archivedTasks
        : (data.columns.find((col) => col.slug === status)?.tasks ?? []);
  return tasks.reduce((max, t) => Math.max(max, (t.position ?? 0) + 1), 0);
}
