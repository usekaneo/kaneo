import { useVirtualizer } from "@tanstack/react-virtual";
import { AnimatePresence, motion } from "motion/react";
import {
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { focusTaskElement } from "@/components/project/task-view-keys/focus-task-element";
import { EASE_OUT } from "@/lib/motion";
import type { SubtaskRow } from "@/lib/subtask-tree";
import useBulkSelectionStore from "@/store/bulk-selection";
import type Task from "@/types/task";
import { listRowRange } from "./list-row-range";

type Row = SubtaskRow<Task>;

type ListTaskRowsProps = {
  label: string;
  rows: Row[];
  windowed: boolean;
  getScrollElement: () => HTMLDivElement | null;
  draggingTaskId: string | null;
  children: (row: Row) => ReactNode;
};

// TaskRow has a fixed h-10 body and a bottom border. Use the first row's
// actual height once mounted so browser font sizes apply to the entire list.
const ROW_ESTIMATE = 41;

export function ListTaskRows({
  rows,
  label,
  windowed,
  getScrollElement,
  draggingTaskId,
  children,
}: ListTaskRowsProps) {
  "use no memo";
  const listRef = useRef<HTMLOListElement>(null);
  const [height, setHeight] = useState(ROW_ESTIMATE);
  const [margin, setMargin] = useState(0);
  const [interacted, setInteracted] = useState<string | null>(null);
  const focused = useBulkSelectionStore((state) =>
    windowed && state.focusedTaskId
      ? (state.focusedTaskRowId ?? state.focusedTaskId)
      : null,
  );
  const indexes = useMemo(
    () => new Map(rows.map((row, index) => [row.rowId, index])),
    [rows],
  );
  const indexOf = (id: string | null) => (id ? indexes.get(id) : undefined);
  const focusedIndex = indexOf(focused);
  const getItemKey = useCallback((index: number) => rows[index].rowId, [rows]);
  const virtualizer = useVirtualizer({
    enabled: windowed,
    count: rows.length,
    // Preserve pinned rows when crossing the threshold before the first
    // viewport measurement.
    initialRect: { height: ROW_ESTIMATE, width: 0 },
    getScrollElement,
    initialOffset: () => getScrollElement()?.scrollTop ?? 0,
    estimateSize: () => height,
    getItemKey,
    scrollMargin: margin,
    overscan: 4,
    // A row can own keyboard focus, an open menu or a drag sensor.
    rangeExtractor: (range) =>
      listRowRange(range, [
        focusedIndex,
        indexOf(interacted),
        indexOf(draggingTaskId),
      ]),
  });
  useLayoutEffect(() => {
    const list = listRef.current;
    const scrollElement = getScrollElement();
    const first = list?.firstElementChild;
    if (!windowed || !list || !first || !scrollElement) return;
    // All sections share a scrollbar. A sibling can move this section by
    // expanding, collapsing or receiving tasks, even without a scroll event.
    const measure = () => {
      const rowHeight = list.firstElementChild?.getBoundingClientRect().height;
      if (!rowHeight) return;
      setHeight(rowHeight);
      setMargin(
        list.getBoundingClientRect().top -
          scrollElement.getBoundingClientRect().top +
          scrollElement.scrollTop,
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(first);
    for (const child of scrollElement.children) observer.observe(child);
    return () => observer.disconnect();
  }, [windowed, getScrollElement, rows]);
  useLayoutEffect(() => {
    if (windowed) virtualizer.measure();
  }, [height, windowed, virtualizer]);

  const task = focusedIndex === undefined ? undefined : rows[focusedIndex].task;
  const taskId = task?.id;
  useLayoutEffect(() => {
    // A shortcut can target an unmounted row, e.g. stepping from a deep link
    // while the sheet keeps DOM focus. Finish the scroll after it mounts or
    // when an optimistic keyboard reorder moves the focused task.
    if (!taskId || !focused || !listRef.current) return;
    const active = document.activeElement;
    const peeking = new URLSearchParams(window.location.search).has("taskId");
    if (
      !peeking &&
      active !== document.body &&
      !active?.hasAttribute("data-task-row-id")
    )
      return;
    focusTaskElement(taskId, !peeking, focused, listRef.current);
  }, [focused, taskId, task?.position]);

  // Keep the same keyed elements on both sides of the threshold. A live
  // update can change the section size while a control or its menu has focus.
  const items = windowed
    ? virtualizer.getVirtualItems()
    : rows.map((row, index) => ({ index, key: row.rowId, start: 0 }));

  return (
    <ol
      ref={listRef}
      aria-label={label}
      className="relative"
      style={windowed ? { height: virtualizer.getTotalSize() } : undefined}
    >
      <AnimatePresence
        initial={false}
        mode={windowed ? "sync" : "popLayout"}
        presenceAffectsLayout={!windowed}
      >
        {items.map(({ index, key, start }) => {
          const row = rows[index];
          return (
            <motion.li
              key={key}
              className={windowed ? "absolute inset-x-0" : undefined}
              style={windowed ? { top: start - margin } : undefined}
              aria-setsize={rows.length}
              aria-posinset={index + 1}
              initial={windowed ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={windowed ? undefined : { opacity: 0 }}
              transition={{ duration: 0.15, ease: EASE_OUT }}
              onFocusCapture={() => setInteracted(row.rowId)}
              onPointerDownCapture={() => setInteracted(row.rowId)}
            >
              {children(row)}
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ol>
  );
}
