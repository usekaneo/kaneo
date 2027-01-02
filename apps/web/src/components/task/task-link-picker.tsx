import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
} from "@/components/ui/command";
import useGlobalSearch from "@/hooks/queries/search/use-global-search";
import { useDebouncedValue } from "@/hooks/use-debounced-value";

type LinkableTask = {
  id: string;
  title: string;
  status?: string;
  taskNumber?: number | null;
  projectSlug?: string;
  projectName?: string;
};

type TaskLinkPickerProps = {
  workspaceId: string;
  label: string;
  placeholder: string;
  excludedIds: ReadonlySet<string>;
  isPending: boolean;
  isError: boolean;
  isLinking: boolean;
  footer?: ReactNode;
  /** Read once on open and listed until the user types. */
  getSuggestions?: () => LinkableTask[];
  onSelect: (taskId: string) => void;
  onClose: () => void;
};

export function TaskLinkPicker({
  workspaceId,
  label,
  placeholder,
  excludedIds,
  isPending,
  isError,
  isLinking,
  footer,
  getSuggestions,
  onSelect,
  onClose,
}: TaskLinkPickerProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [suggestions] = useState(() => getSuggestions?.() ?? []);
  const debouncedQuery = useDebouncedValue(query.trim(), 200);
  const search = useGlobalSearch({
    workspaceId,
    type: "tasks",
    q: debouncedQuery,
    limit: 50,
  });
  const waiting = query.trim() !== debouncedQuery || search.isFetching;
  const failed = search.isError || isError;
  const candidates: LinkableTask[] = debouncedQuery
    ? (search.data?.results ?? []).filter((item) => item.type === "task")
    : suggestions;
  const items =
    waiting || failed
      ? []
      : candidates.filter((item) => !excludedIds.has(item.id));

  return (
    <CommandDialog open onOpenChange={(open) => !open && onClose()}>
      <CommandDialogPopup aria-label={label}>
        <Command items={items} filter={null}>
          <CommandInput
            placeholder={placeholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <CommandPanel>
            {failed ? (
              <p role="alert" className="p-4 text-sm text-destructive">
                {t("tasks:subtasks.searchError")}
              </p>
            ) : waiting || isPending ? (
              <p role="status" className="p-4 text-sm text-muted-foreground">
                {t("tasks:subtasks.loading")}
              </p>
            ) : (
              <CommandEmpty>
                {debouncedQuery
                  ? t("tasks:relations.noTasksFound")
                  : t("tasks:subtasks.searchPrompt")}
              </CommandEmpty>
            )}
            <CommandList>
              {(item: LinkableTask) => (
                <CommandItem
                  key={item.id}
                  value={item.id}
                  disabled={isLinking || isPending}
                  onClick={() => onSelect(item.id)}
                  className="flex items-center gap-3"
                >
                  {item.projectSlug && item.taskNumber != null && (
                    <span className="shrink-0 text-muted-foreground text-xs">
                      {item.projectSlug}-{item.taskNumber}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  {item.status === "archived" && (
                    <span className="shrink-0 text-muted-foreground text-xs">
                      {t("tasks:status.archived")}
                    </span>
                  )}
                  {item.projectName && (
                    <span className="max-w-2/5 shrink-0 truncate text-muted-foreground text-xs">
                      {item.projectName}
                    </span>
                  )}
                </CommandItem>
              )}
            </CommandList>
          </CommandPanel>
          {footer}
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  );
}
