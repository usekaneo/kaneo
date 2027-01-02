import { Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/cn";
import { taskChipClass } from "./task-chip-class";

export function BlockedChip() {
  const { t } = useTranslation();

  return (
    <span
      className={cn(
        taskChipClass,
        "cursor-default hover:border-chip-border hover:bg-transparent",
      )}
    >
      <Lock aria-hidden="true" className="text-chip-icon" />
      {t("tasks:relations.blocked")}
    </span>
  );
}
