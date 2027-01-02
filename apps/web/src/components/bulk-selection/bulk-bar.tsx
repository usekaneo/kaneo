import type { SelectionTokens } from "@/store/remove-from-selection";
import {
  Archive,
  ArrowDownToLine,
  ArrowUpToLine,
  CircleDot,
  Tag,
  Trash2,
  UserRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PriorityGlyph } from "@/components/task-chips/priority-glyph";
import { cn } from "@/lib/cn";
import { Toolbar } from "../ui/toolbar";
import { barButtonClass } from "./bar-button-class";
import { BarTooltip } from "./bar-tooltip";
import {
  BulkActionCommand,
  type BulkCommandGroup,
  type BulkCommandItem,
} from "./bulk-action-command";
import { BulkCountChip } from "./bulk-count-chip";
import { BulkDeleteConfirm } from "./bulk-delete-confirm";
import { BulkDueDatePopover } from "./bulk-due-date-popover";
import { useBulkRequestStore } from "./bulk-request-store";
import { BulkMoreMenu } from "./bulk-more-menu";
import type { OptionMenuItem } from "@/components/common/option-menu/option-menu-item";
import { BulkOptionPopover } from "./bulk-option-popover";
import { toolbarPresenceClass } from "./toolbar-presence-class";
import { useBulkActions } from "./use-bulk-actions";
import { useBulkMove } from "./use-bulk-move";
import { useBulkOptions } from "./use-bulk-options";
import { useBulkSelectionKeys } from "./use-bulk-selection-keys";
import { useToolbarPresence } from "./use-toolbar-presence";

type BulkBarProps = {
  variant: "board" | "backlog";
  selectionTokens: SelectionTokens;
  clearSelection: () => void;
  removeFromSelection: (submitted: SelectionTokens) => void;
  selectAll: () => void;
  getFocusedTaskId: () => string | null;
};

const toCommandItems = (
  prefix: string,
  options: OptionMenuItem[],
  run: (value: string) => unknown,
): BulkCommandItem[] =>
  options.map((option) => ({
    value: `${prefix}-${option.value}`,
    label: option.label,
    icon: option.icon,
    onRun: () => void run(option.value),
  }));

export function BulkBar({
  variant,
  selectionTokens,
  clearSelection,
  removeFromSelection,
  selectAll,
  getFocusedTaskId,
}: BulkBarProps) {
  const { t } = useTranslation();
  const actions = useBulkActions(selectionTokens, removeFromSelection);
  const move = useBulkMove(selectionTokens, removeFromSelection);
  const options = useBulkOptions(actions);
  const { mounted, hidden, displayCount } = useToolbarPresence(actions.count);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandGroup, setCommandGroup] = useState<string | null>(null);
  const openCommand = (group: string | null) => {
    setCommandGroup(group);
    setCommandOpen(true);
  };
  useBulkSelectionKeys({
    hasSelection: actions.count > 0,
    selectAll,
    clearSelection,
  });
  const request = useBulkRequestStore((state) => state.request);

  useEffect(() => {
    if (actions.count === 0) useBulkRequestStore.getState().release();
  }, [actions.count]);

  useEffect(() => {
    if (request !== "delete" || actions.count === 0) return;
    useBulkRequestStore.getState().consume();
    actions.deleteConfirm.request();
  }, [request, actions]);

  const focusedTaskElement = () => {
    const taskId = getFocusedTaskId();
    return taskId
      ? document.querySelector<HTMLElement>(`[data-task-id="${taskId}"]`)
      : null;
  };

  const dismissTemporary = () => {
    const { temporaryTaskId, release } = useBulkRequestStore.getState();
    release();
    if (
      temporaryTaskId &&
      selectionTokens.size === 1 &&
      selectionTokens.has(temporaryTaskId)
    )
      clearSelection();
  };

  const can = actions.permissions;
  if (!mounted) return null;
  if (!can.edit && !can.delete && !can.assign && !can.labels) return null;

  const groups: BulkCommandGroup[] = [
    variant === "board" && can.edit
      ? {
          value: "status",
          label: t("tasks:bulk.changeStatus"),
          items: toCommandItems(
            "status",
            options.columnOptions,
            actions.changeStatus,
          ),
        }
      : null,
    can.edit
      ? {
          value: "priority",
          label: t("tasks:bulk.setPriority"),
          items: toCommandItems(
            "priority",
            options.priorityOptions,
            actions.setPriority,
          ),
        }
      : null,
    can.assign
      ? {
          value: "assign",
          label: t("tasks:bulk.assignTo"),
          items: toCommandItems(
            "assign",
            options.memberOptions,
            actions.assign,
          ),
        }
      : null,
    can.labels
      ? {
          value: "label",
          label: t("tasks:bulk.addLabel"),
          items: toCommandItems(
            "label",
            options.labelOptions,
            actions.addLabel,
          ),
        }
      : null,
    can.labels
      ? {
          value: "remove-label",
          label: t("tasks:bulk.removeLabel"),
          items: toCommandItems(
            "remove-label",
            options.removableLabelOptions,
            actions.removeLabel,
          ),
        }
      : null,
    can.edit
      ? {
          value: "move",
          label: t("tasks:bulk.moveToProject"),
          items: toCommandItems("move", move.projectOptions, move.pickProject),
        }
      : null,
    can.edit || can.delete
      ? {
          value: "actions",
          label: t("tasks:bulk.actions"),
          items: [
            ...(can.edit
              ? [
                  {
                    value: "bulk-archive",
                    label: t("tasks:bulk.archive"),
                    icon: <Archive className="size-4 text-muted-foreground" />,
                    onRun: () => void actions.archive(),
                  },
                ]
              : []),
            ...(can.delete
              ? [
                  {
                    value: "bulk-delete",
                    label: t("tasks:bulk.delete"),
                    icon: <Trash2 className="size-4 text-muted-foreground" />,
                    onRun: actions.deleteConfirm.request,
                  },
                ]
              : []),
          ],
        }
      : null,
  ].filter((group): group is BulkCommandGroup => Boolean(group?.items.length));

  const hasGroup = (value: string) =>
    groups.some((group) => group.value === value);

  const moveLabel =
    variant === "board"
      ? t("tasks:bulk.moveToBacklog")
      : t("tasks:bulk.moveToBoard");

  return (
    <div
      inert={hidden}
      className={cn(
        "-translate-x-1/2 fixed bottom-[max(1.5rem,env(safe-area-inset-bottom,0px))] left-1/2 z-50 max-w-[calc(100vw-2rem)] transition-[translate,opacity,visibility] ease-out max-sm:right-4 max-sm:left-4 max-sm:translate-x-0 sm:w-max",
        toolbarPresenceClass(hidden),
      )}
    >
      <Toolbar className="min-h-10 flex-wrap items-center justify-evenly gap-x-2 gap-y-1 rounded-xl border-border/80 bg-popover px-1.5 py-1 shadow-lg/8 max-sm:min-h-12 max-sm:gap-x-0.5 max-sm:px-1">
        <BulkCountChip count={displayCount} onClear={clearSelection} />
        <div className="flex flex-wrap items-center justify-center gap-0.5">
          {variant === "board" && can.edit && (
            <BulkOptionPopover
              icon={<CircleDot />}
              label={t("tasks:status.label")}
              placeholder={t("tasks:bulk.statusPlaceholder")}
              options={options.columnOptions}
              onSelect={(value) => void actions.changeStatus(value)}
              picker="status"
              onDismiss={dismissTemporary}
              returnFocus={focusedTaskElement}
            />
          )}
          {can.edit && (
            <BulkOptionPopover
              icon={<PriorityGlyph priority="high" />}
              label={t("tasks:priority.label")}
              placeholder={t("tasks:bulk.priorityPlaceholder")}
              options={options.priorityOptions}
              onSelect={(value) => void actions.setPriority(value)}
              picker="priority"
              onDismiss={dismissTemporary}
              returnFocus={focusedTaskElement}
            />
          )}
          {can.assign && (
            <BulkOptionPopover
              icon={<UserRound />}
              label={t("tasks:assignee.label")}
              placeholder={t("tasks:bulk.assigneePlaceholder")}
              options={options.memberOptions}
              onSelect={(value) => void actions.assign(value)}
              picker="assignee"
              onDismiss={dismissTemporary}
              returnFocus={focusedTaskElement}
            />
          )}
          {can.labels && (
            <BulkOptionPopover
              icon={<Tag />}
              label={t("tasks:properties.labels")}
              placeholder={t("tasks:bulk.labelPlaceholder")}
              options={options.labelOptions}
              onSelect={(value) => void actions.addLabel(value)}
              picker="labels"
              onDismiss={dismissTemporary}
              returnFocus={focusedTaskElement}
            />
          )}
          {can.edit && (
            <BulkDueDatePopover
              onSelect={(date) => void actions.setDueDate(date ?? undefined)}
              onDismiss={dismissTemporary}
              returnFocus={focusedTaskElement}
            />
          )}
          {can.edit &&
            (variant === "board" ? (
              <BarTooltip label={moveLabel}>
                <button
                  type="button"
                  onClick={() => void actions.moveToBacklog()}
                  className={cn(barButtonClass, "ms-1.5")}
                >
                  <ArrowDownToLine />
                  <span className="max-lg:sr-only">{moveLabel}</span>
                </button>
              </BarTooltip>
            ) : (
              <BulkOptionPopover
                icon={<ArrowUpToLine />}
                label={moveLabel}
                placeholder={t("tasks:bulk.columnPlaceholder")}
                options={options.columnOptions}
                onSelect={(value) => void actions.moveToBoard(value)}
                className="ms-1.5"
                picker="status"
                onDismiss={dismissTemporary}
                returnFocus={focusedTaskElement}
              />
            ))}
          {groups.length > 0 && (
            <BulkMoreMenu
              onSearch={() => openCommand(null)}
              onMoveToProject={
                hasGroup("move") ? () => openCommand("move") : undefined
              }
              onRemoveLabel={
                hasGroup("remove-label")
                  ? () => openCommand("remove-label")
                  : undefined
              }
              onArchive={can.edit ? () => void actions.archive() : undefined}
              onDelete={can.delete ? actions.deleteConfirm.request : undefined}
            />
          )}
        </div>
      </Toolbar>

      <BulkActionCommand
        open={commandOpen}
        onOpenChange={setCommandOpen}
        groups={
          commandGroup
            ? groups.filter((group) => group.value === commandGroup)
            : groups
        }
      />

      <BulkActionCommand
        open={move.status.open}
        onOpenChange={move.status.onOpenChange}
        groups={[
          {
            value: "move-status",
            label: t("tasks:bulk.moveToProjectStatus"),
            items: toCommandItems(
              "move-status",
              move.status.options,
              move.status.pick,
            ),
          },
        ]}
      />

      <BulkDeleteConfirm
        open={actions.deleteConfirm.open}
        count={actions.deleteConfirm.count}
        pending={actions.deleteConfirm.pending}
        onOpenChange={(open) => {
          actions.deleteConfirm.onOpenChange(open);
          if (!open) dismissTemporary();
        }}
        onConfirm={() => void actions.deleteConfirm.confirm()}
      />
    </div>
  );
}
