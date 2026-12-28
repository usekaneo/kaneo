import { useTranslation } from "react-i18next";
import { cn } from "@/lib/cn";
import { PERIODS, type Period } from "./period";

export const TASK_VIEWS = ["status", "person", "project", "calendar"] as const;

export type TaskView = (typeof TASK_VIEWS)[number];

export const parseTaskView = (raw: unknown): TaskView =>
  TASK_VIEWS.find((view) => view === raw) ?? "status";

type SegmentsProps<T extends string> = {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
};

function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: SegmentsProps<T>) {
  return (
    <fieldset
      aria-label={label}
      className="flex h-7 min-w-0 max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-border/80 bg-background p-0.5 dark:bg-input/32"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "inline-flex h-6 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-[calc(var(--radius-lg)-3px)] px-2.5 text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
            value === option.value
              ? "bg-accent text-foreground shadow-xs/5"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}

type ViewBarProps = {
  view: TaskView;
  onViewChange: (view: TaskView) => void;
  period: Period;
  onPeriodChange: (period: Period) => void;
};

export default function ViewBar({
  view,
  onViewChange,
  period,
  onPeriodChange,
}: ViewBarProps) {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-border/80 border-b px-2 py-1.5 sm:px-3">
      <Segments
        label={t("workspace:tasks.viewLabel")}
        value={view}
        onChange={onViewChange}
        options={TASK_VIEWS.map((value) => ({
          value,
          label: t(`workspace:tasks.views.${value}`),
        }))}
      />
      <Segments
        label={t("workspace:tasks.periodLabel")}
        value={period}
        onChange={onPeriodChange}
        options={PERIODS.map((value) => ({
          value,
          label: t(`workspace:tasks.periods.${value}`),
        }))}
      />
    </div>
  );
}
