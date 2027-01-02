import type { HeroTask } from "./hero-tasks";

export function HeroCard({
  task,
  nextColumn,
  onAdvance,
}: {
  task: HeroTask;
  nextColumn: string;
  onAdvance: (id: string) => void;
}) {
  const done = task.column === "done";
  return (
    <button
      aria-label={`${task.title}. Move to ${nextColumn}`}
      className="group relative block w-full cursor-pointer rounded-lg bg-white p-2 text-left text-ink shadow-[0_2px_0_rgb(0_0_0/0.25)] transition-[translate] duration-150 focus-visible:outline-3 focus-visible:outline-brand focus-visible:outline-offset-2 sm:rounded-xl sm:p-4 motion-safe:hover:-translate-y-1"
      data-hero-task={task.id}
      onClick={() => onAdvance(task.id)}
      type="button"
    >
      <span className="flex items-center justify-between gap-2 font-mono text-[0.625rem] text-ink/55 sm:text-xs">
        {task.id}
        <span className="flex size-6 items-center justify-center rounded-full bg-ink/8 font-sans font-semibold text-[0.625rem] text-ink/75 max-sm:hidden">
          {task.assignee}
        </span>
      </span>
      <span
        className={`mt-1 block font-medium text-[0.8125rem] leading-tight sm:text-lg ${done ? "text-ink/60 line-through decoration-ink/30" : ""}`}
      >
        {task.title}
      </span>
      <span className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-ink/12 px-2 py-0.5 font-medium text-ink/75 text-xs max-sm:hidden">
        <span className={`size-1.5 rounded-full ${task.color}`} />
        {task.label}
      </span>
    </button>
  );
}
