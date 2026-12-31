import type Task from "@/types/task";

export type ProjectWithTasks = {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  columns: Array<{
    id: string;
    name: string;
    isFinal: boolean;
    tasks: Task[];
  }>;
};
