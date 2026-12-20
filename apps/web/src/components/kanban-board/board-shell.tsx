import {
  type DropAnimation,
  DragOverlay,
  defaultDropAnimationSideEffects,
  MouseSensor,
  TouchSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useReducedMotion } from "motion/react";
import { useEffect } from "react";
import { useProjectBackground } from "@/hooks/use-project-background";
import { EASE_OUT_CSS } from "@/lib/motion";
import { useBackgroundStore } from "@/store/background";
import useBulkSelectionStore from "@/store/bulk-selection";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import TaskCardContent from "./task-card/task-card-content";

export function useBoardShell({
  project,
  disableDragDrop,
  activeId,
}: {
  project: ProjectWithTasks;
  disableDragDrop: boolean;
  activeId: UniqueIdentifier | null;
}) {
  const setAvailableTasks = useBulkSelectionStore(
    (state) => state.setAvailableTasks,
  );
  const clearFocus = useBulkSelectionStore((state) => state.clearFocus);
  const background = useProjectBackground({
    backgroundVersion: project.backgroundVersion,
    projectId: project.id,
    viewMode: "board",
  });
  const { setBackground } = useBackgroundStore();

  useEffect(() => {
    setBackground(background);
  }, [background, setBackground]);

  useEffect(() => {
    return () => setBackground(null);
  }, [setBackground]);

  useEffect(() => {
    if (project?.columns) {
      setAvailableTasks(
        project.columns.flatMap((column) =>
          column.tasks.map((task) => task.id),
        ),
      );
    }
  }, [project, setAvailableTasks]);

  useEffect(() => {
    clearFocus();
  }, [clearFocus]);

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: disableDragDrop ? 999999 : 8 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: disableDragDrop ? 999999 : 250,
        tolerance: 10,
      },
    }),
  );

  const activeTask = activeId
    ? project.columns
        .flatMap((col) => col.tasks)
        .find((task) => task.id === activeId)
    : null;

  return { background, sensors, activeTask };
}

export function BoardDragOverlay({
  activeTask,
  activeIsFinal,
  disableDropAnimation,
}: {
  activeTask: Task | null | undefined;
  activeIsFinal?: boolean;
  disableDropAnimation: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const dropAnimation: DropAnimation = {
    sideEffects: defaultDropAnimationSideEffects({
      styles: { active: { opacity: "0.8" } },
    }),
    duration: 250,
    easing: EASE_OUT_CSS,
  };

  return (
    <DragOverlay
      dropAnimation={
        reduceMotion || disableDropAnimation ? null : dropAnimation
      }
    >
      {activeTask ? (
        <div className="rotate-1 scale-[1.03] shadow-lg transition-[rotate,scale] duration-150 ease-out starting:rotate-0 starting:scale-100 motion-reduce:transition-none">
          <div className="ring-2 ring-ring/35 rounded-lg">
            <TaskCardContent
              task={activeTask}
              isFinalColumn={activeIsFinal}
              disableDragDrop
              isDragging
            />
          </div>
        </div>
      ) : null}
    </DragOverlay>
  );
}
