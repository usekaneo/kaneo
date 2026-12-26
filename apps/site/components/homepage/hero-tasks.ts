export const heroColumns = [
  { id: "todo", name: "To do" },
  { id: "doing", name: "In progress" },
  { id: "done", name: "Done" },
] as const;

export type HeroColumnId = (typeof heroColumns)[number]["id"];

export type HeroTask = {
  id: string;
  title: string;
  assignee: string;
  label: string;
  color: string;
  column: HeroColumnId;
};

export const heroTasks: HeroTask[] = [
  {
    id: "KAN-31",
    title: "Write the release notes",
    assignee: "AM",
    label: "Docs",
    color: "bg-blue-500",
    column: "todo",
  },
  {
    id: "KAN-36",
    title: "Invite the design team",
    assignee: "SR",
    label: "Team",
    color: "bg-purple-500",
    column: "todo",
  },
  {
    id: "KAN-27",
    title: "Test the upgrade path",
    assignee: "TR",
    label: "Self-hosting",
    color: "bg-emerald-500",
    column: "doing",
  },
  {
    id: "KAN-29",
    title: "Fix the menu in Safari",
    assignee: "JC",
    label: "Bug",
    color: "bg-red-500",
    column: "doing",
  },
  {
    id: "KAN-22",
    title: "Turn Gantt into a plugin",
    assignee: "TR",
    label: "Plugins",
    color: "bg-amber-500",
    column: "done",
  },
  {
    id: "KAN-12",
    title: "Cancel the status meeting",
    assignee: "SR",
    label: "Team",
    color: "bg-purple-500",
    column: "done",
  },
];

/** Moves a task to the top of the next column; Done wraps around to To do. */
export function advanceTask(tasks: HeroTask[], id: string): HeroTask[] {
  const task = tasks.find((entry) => entry.id === id);
  if (!task) return tasks;
  const index = heroColumns.findIndex((column) => column.id === task.column);
  const next = heroColumns[(index + 1) % heroColumns.length];
  return [
    { ...task, column: next.id },
    ...tasks.filter((entry) => entry.id !== id),
  ];
}
