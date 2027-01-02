import { create } from "zustand";
import type { MovableSubtask } from "@/fetchers/task/preview-subtask-moves";

export type SubtaskMoveRequest = {
  parentId: string;
  subtasks: MovableSubtask[];
  status: string;
  answer: (moveSubtasks: boolean) => void;
};

type SubtaskMoveStore = { requests: SubtaskMoveRequest[] };

/** Moves waiting for an answer, oldest first. */
export const useSubtaskMoveStore = create<SubtaskMoveStore>(() => ({
  requests: [],
}));
