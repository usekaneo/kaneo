import {
  type CollisionDetection,
  closestCorners,
  type DroppableContainer,
} from "@dnd-kit/core";
import type { ProjectWithTasks } from "@/types/project";

const CELL_GAP = 12;

type SwimlaneCellData = {
  type?: string;
  laneId?: string;
  column?: ProjectWithTasks["columns"][number];
};

export const swimlaneCollisionDetection: CollisionDetection = (args) => {
  const {
    pointerCoordinates: pointer,
    droppableContainers,
    droppableRects,
  } = args;
  if (!pointer) return closestCorners(args);

  let cell: DroppableContainer | undefined;
  let bestDistance = CELL_GAP;

  for (const container of droppableContainers) {
    if (
      (container.data.current as SwimlaneCellData | undefined)?.type !==
      "swimlane-cell"
    ) {
      continue;
    }
    const rect = droppableRects.get(container.id);
    if (!rect) continue;
    const dx = Math.max(rect.left - pointer.x, pointer.x - rect.right, 0);
    const dy = Math.max(rect.top - pointer.y, pointer.y - rect.bottom, 0);
    const distance = Math.hypot(dx, dy);
    if (distance === 0) {
      cell = container;
      bestDistance = 0;
      break;
    }
    if (distance < bestDistance) {
      cell = container;
      bestDistance = distance;
    }
  }

  const cellRect = cell && droppableRects.get(cell.id);
  if (!cell || !cellRect) return [];

  let closest: { id: string | number } = { id: cell.id };
  let closestDistance = Number.POSITIVE_INFINITY;
  const tasks =
    (cell.data.current as SwimlaneCellData | undefined)?.column?.tasks ?? [];

  for (const task of tasks) {
    const rect = droppableRects.get(task.id);
    if (!rect || rect.bottom < cellRect.top || rect.top > cellRect.bottom) {
      continue;
    }
    const distance =
      pointer.y >= rect.top && pointer.y <= rect.bottom
        ? 0
        : Math.abs(rect.top + rect.height / 2 - pointer.y);
    if (distance < closestDistance) {
      closest = { id: task.id };
      closestDistance = distance;
    }
  }

  return [closest];
};
