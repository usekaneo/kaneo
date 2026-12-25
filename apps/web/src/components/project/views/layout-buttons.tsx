import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/cn";
import { layoutColumns } from "./layout-columns";
import type { ProjectView } from "./project-views";

export type LayoutOption = {
  id: ProjectView;
  label: string;
  icon: ReactNode;
};

type LayoutButtonsProps = {
  layouts: LayoutOption[];
  currentView: ProjectView;
  onSelect: (view: ProjectView) => void;
};

export function LayoutButtons({
  layouts,
  currentView,
  onSelect,
}: LayoutButtonsProps) {
  const { t } = useTranslation();

  return (
    <div
      role="group"
      aria-label={t("tasks:display.layout")}
      className="grid gap-1 rounded-lg border border-border/80 bg-background p-1 dark:bg-input/32"
      style={{
        gridTemplateColumns: `repeat(${layoutColumns(layouts.length)}, minmax(0, 1fr))`,
      }}
    >
      {layouts.map((layout) => {
        const active = layout.id === currentView;
        return (
          <button
            key={layout.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(layout.id)}
            className={cn(
              "flex h-13 min-w-0 flex-col items-center justify-center gap-1 rounded-[calc(var(--radius-lg)-5px)] px-1 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-accent text-foreground"
                : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
            )}
          >
            <span aria-hidden="true" className="flex">
              {layout.icon}
            </span>
            <span className="max-w-full truncate">{layout.label}</span>
          </button>
        );
      })}
    </div>
  );
}
