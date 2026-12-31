import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { type FilterEntry, rootFilterEntries } from "./filter-entries";
import { FilterListbox } from "./filter-listbox";
import type { FilterSubject } from "./filter-subject";
import { FilterSubjectPanel } from "./filter-subject-panel";
import { isMovingTowardRect } from "./is-moving-toward-rect";

const HOVER_DELAY_MS = 120;

export function FilterRootPanel({
  subjects,
  onApplied,
}: {
  subjects: FilterSubject[];
  onApplied?: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [nested, setNested] = useState<{
    subjectId: string;
    anchor: HTMLElement;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const submenuRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const checkedPointer = useRef<{ x: number; y: number } | null>(null);
  const nestedSubject = subjects.find(
    (subject) => subject.id === nested?.subjectId,
  );

  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  const openNested = (entry: FilterEntry, anchor: HTMLElement) => {
    window.clearTimeout(hoverTimer.current);
    setNested(
      entry.opensSubject ? { subjectId: entry.opensSubject, anchor } : null,
    );
  };

  // While the pointer is still heading toward the open submenu, keep it open
  // and check again instead of switching to the row it passes over.
  const openNestedOnHover = (entry: FilterEntry, anchor: HTMLElement) => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => {
      const from = checkedPointer.current;
      const to = pointer.current;
      checkedPointer.current = to;
      const submenu = submenuRef.current?.getBoundingClientRect();
      if (from && to && submenu && isMovingTowardRect(from, to, submenu)) {
        openNestedOnHover(entry, anchor);
        return;
      }
      openNested(entry, anchor);
    }, HOVER_DELAY_MS);
  };

  const closeNested = () => {
    setNested(null);
    inputRef.current?.focus();
  };

  return (
    <div
      className="-mx-1 -my-0.5"
      onPointerMove={(event) => {
        pointer.current = { x: event.clientX, y: event.clientY };
      }}
    >
      <FilterListbox
        placeholder={t("tasks:filterMenu.addFilter")}
        groups={rootFilterEntries(
          subjects,
          query,
          t("tasks:common.customFields"),
        )}
        query={query}
        onQueryChange={(next) => {
          setQuery(next);
          setNested(null);
        }}
        emptyLabel={t("tasks:filterMenu.noResults")}
        activeValue={nested ? `subject:${nested.subjectId}` : null}
        inputRef={inputRef}
        onEntrySelect={(entry, element) => {
          if (entry.opensSubject) {
            openNested(entry, element);
          } else {
            entry.toggle?.();
          }
        }}
        onEntryHover={openNestedOnHover}
        onInputKeyDown={(event, highlighted) => {
          if (event.key === "ArrowRight" && highlighted?.entry.opensSubject) {
            event.preventDefault();
            openNested(highlighted.entry, highlighted.element);
          }
        }}
      />
      <Popover
        open={!!nestedSubject}
        onOpenChange={(open) => {
          if (!open) closeNested();
        }}
      >
        <PopoverContent
          ref={submenuRef}
          onPointerEnter={() => window.clearTimeout(hoverTimer.current)}
          anchor={nested?.anchor}
          side="left"
          align="start"
          sideOffset={6}
          alignOffset={-5}
          finalFocus={inputRef}
          positionerClassName="transition-none"
          className={nestedSubject?.onDateApply ? "w-80" : "w-64"}
        >
          {nestedSubject && (
            <FilterSubjectPanel
              key={nestedSubject.id}
              subject={nestedSubject}
              onBack={closeNested}
              onApplied={() => {
                window.clearTimeout(hoverTimer.current);
                setNested(null);
                onApplied?.();
              }}
            />
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
