import { useTranslation } from "react-i18next";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  type BoardGroupBy,
  useUserPreferencesStore,
} from "@/store/user-preferences";

export function GroupByControl() {
  const { t } = useTranslation();
  const groupBy = useUserPreferencesStore((state) => state.boardGroupBy);
  const setGroupBy = useUserPreferencesStore((state) => state.setBoardGroupBy);
  const label = t("tasks:display.groupBy");
  const optionLabels: Record<BoardGroupBy, string> = {
    none: t("tasks:display.groupByOptions.none"),
    assignee: t("tasks:display.groupByOptions.assignee"),
  };

  return (
    <div className="flex items-center gap-2">
      <span className="flex-1 text-sm">{label}</span>
      <Select
        value={groupBy}
        onValueChange={(value) => {
          if (value === "none" || value === "assignee") setGroupBy(value);
        }}
      >
        <SelectTrigger size="sm" className="w-40" aria-label={label}>
          <SelectValue>{optionLabels[groupBy]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">{optionLabels.none}</SelectItem>
          <SelectItem value="assignee">{optionLabels.assignee}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
