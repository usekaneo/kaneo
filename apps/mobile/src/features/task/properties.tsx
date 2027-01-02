import { CalendarDays, CalendarPlus, Tag } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";

import { AvatarStack, EmptyAvatar } from "@/components/avatar";
import { PriorityIcon, StatusIcon } from "@/components/icons";
import { assigneeOptions, priorityOptions } from "@/components/picker-options";
import { DatePickerSheet } from "@/components/pickers";
import { OptionSheet } from "@/components/sheet";
import { Txt } from "@/components/text";
import { changeTaskAssignee } from "@/lib/change-task-assignee";
import { taskAssignees } from "@/lib/task-assignees";
import { LabelDot, Touch } from "@/components/ui";
import { api } from "@/lib/api/endpoints";
import type { WorkspaceMember } from "@/lib/api/types";
import { displayDueDate } from "@/lib/display-due-date";
import { formatDate, toApiDate } from "@/lib/format";
import { useAction } from "@/lib/query";
import { useWorkspaceCapabilities } from "@/lib/use-workspace-capabilities";
import { priorityLabel, STATUS_ARCHIVED, STATUS_PLANNED } from "@/lib/style";
import { useColors } from "@/theme";

import { LabelPickerSheet } from "./label-picker";
import { taskStatus } from "./task-status";
import { statusName, type TaskDetail } from "./use-task";

type Picker =
  | "status"
  | "priority"
  | "assignee"
  | "due"
  | "start"
  | "labels"
  | null;

function PropChip({
  children,
  onPress,
  danger,
  dashed,
}: {
  children: ReactNode;
  onPress?: () => void;
  danger?: boolean;
  dashed?: boolean;
}) {
  const c = useColors();
  return (
    <Touch
      onPress={onPress}
      disabled={!onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 32,
        paddingHorizontal: 10,
        borderRadius: 8,
        borderWidth: 1,
        borderStyle: dashed ? "dashed" : "solid",
        borderColor: danger
          ? c.dangerBorder
          : dashed
            ? c.fillStrong
            : c.hairline,
        backgroundColor: danger ? c.dangerSoft : "transparent",
      }}
    >
      {children}
    </Touch>
  );
}

export function Properties({
  detail,
  members,
  currentUserId,
  workspaceId,
}: {
  detail: TaskDetail;
  members: WorkspaceMember[];
  currentUserId: string;
  workspaceId?: string | null;
}) {
  const { t } = useTranslation(["mobile"]);
  const c = useColors();
  const { run } = useAction();
  const [picker, setPicker] = useState<Picker>(null);
  const { task, columns, labels } = detail;
  const { data: capabilities } = useWorkspaceCapabilities(workspaceId ?? "");
  const canChangeLabels =
    capabilities?.updateTasks && capabilities.updateLabels;
  const assignees = taskAssignees(task);
  const assigneeIds = assignees.map((assignee) => assignee.id);
  const assigneeNames = assignees.map((assignee) => assignee.name).join(", ");
  const dueDate = displayDueDate(task);
  const hasPriority = !!task.priority && task.priority !== "no-priority";
  const { column, late, overdue } = taskStatus(task, columns);
  const close = () => setPicker(null);

  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <PropChip onPress={() => setPicker("status")}>
        <StatusIcon
          status={task.status}
          icon={column?.icon}
          isFinal={column?.isFinal}
          size={14}
        />
        <Txt variant="meta" weight="medium">
          {statusName(task.status, column)}
        </Txt>
      </PropChip>
      <PropChip onPress={() => setPicker("priority")} dashed={!hasPriority}>
        <PriorityIcon priority={task.priority} />
        <Txt
          variant="meta"
          weight="medium"
          tone={hasPriority ? "ink" : "muted"}
        >
          {hasPriority
            ? priorityLabel(task.priority)
            : t("mobile:taskFields.priority")}
        </Txt>
      </PropChip>
      <PropChip
        onPress={() => setPicker("due")}
        danger={overdue}
        dashed={!dueDate}
      >
        <CalendarDays
          size={14}
          color={overdue ? c.danger : dueDate ? c.ink2 : c.muted}
          strokeWidth={2}
        />
        <Txt
          variant="meta"
          weight="medium"
          color={overdue ? c.danger : dueDate ? c.ink : c.muted}
        >
          {dueDate
            ? overdue
              ? t("mobile:taskFields.overdue", {
                  date: formatDate(dueDate),
                  count: late,
                })
              : formatDate(dueDate)
            : t("mobile:taskFields.dueDate")}
        </Txt>
      </PropChip>
      <PropChip
        onPress={() => setPicker("assignee")}
        dashed={!assignees.length}
      >
        {assignees.length ? (
          <AvatarStack people={assignees} />
        ) : (
          <EmptyAvatar size={18} />
        )}
        <Txt
          variant="meta"
          weight="medium"
          numberOfLines={1}
          tone={assignees.length ? "ink" : "muted"}
        >
          {assigneeNames || t("mobile:taskFields.assignee")}
        </Txt>
      </PropChip>
      <PropChip
        onPress={canChangeLabels ? () => setPicker("labels") : undefined}
        dashed={!labels.length}
      >
        {labels.length ? (
          labels.map((l) => (
            <View
              key={l.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                marginRight: 4,
              }}
            >
              <LabelDot color={l.color} />
              <Txt variant="meta" weight="medium">
                {l.name}
              </Txt>
            </View>
          ))
        ) : (
          <>
            <Tag size={14} color={c.muted} strokeWidth={2} />
            <Txt variant="meta" weight="medium" tone="muted">
              {t("mobile:taskFields.labels")}
            </Txt>
          </>
        )}
      </PropChip>
      <PropChip onPress={() => setPicker("start")} dashed={!task.startDate}>
        {task.startDate ? (
          <CalendarDays size={14} color={c.ink2} strokeWidth={2} />
        ) : (
          <CalendarPlus size={14} color={c.muted} strokeWidth={2} />
        )}
        <Txt
          variant="meta"
          weight="medium"
          tone={task.startDate ? "ink" : "muted"}
        >
          {task.startDate
            ? t("mobile:taskFields.starts", {
                date: formatDate(task.startDate),
              })
            : t("mobile:taskFields.startDate")}
        </Txt>
      </PropChip>

      <OptionSheet
        visible={picker === "status"}
        onClose={close}
        title={t("mobile:taskFields.status")}
        selected={task.status}
        options={[
          {
            value: STATUS_PLANNED,
            label: t("mobile:taskFields.planned"),
            leading: <StatusIcon status={STATUS_PLANNED} />,
          },
          ...columns.map((col) => ({
            value: col.slug,
            label: col.name,
            hint: col.isFinal ? t("mobile:taskFields.doneColumn") : null,
            leading: (
              <StatusIcon
                status={col.slug}
                icon={col.icon}
                isFinal={col.isFinal}
              />
            ),
          })),
          {
            value: STATUS_ARCHIVED,
            label: t("mobile:taskFields.archived"),
            leading: <StatusIcon status={STATUS_ARCHIVED} />,
          },
        ]}
        onSelect={(status) => run(() => api.updateStatus(task.id, status))}
      />
      <OptionSheet
        visible={picker === "priority"}
        onClose={close}
        title={t("mobile:taskFields.priority")}
        selected={task.priority ?? "no-priority"}
        options={priorityOptions().reverse()}
        onSelect={(priority) =>
          run(() => api.updatePriority(task.id, priority))
        }
      />
      <OptionSheet
        visible={picker === "assignee"}
        onClose={close}
        title={t("mobile:taskFields.assignee")}
        searchable
        searchPlaceholder={t("mobile:taskFields.searchPeople")}
        selected={assigneeIds.length ? assigneeIds : null}
        options={assigneeOptions(
          members,
          currentUserId,
          t("mobile:taskFields.unassigned"),
          (name) => t("mobile:taskFields.you", { name }),
        )}
        onSelect={(userId) => run(() => changeTaskAssignee(task, userId))}
      />
      <DatePickerSheet
        visible={picker === "due"}
        onClose={close}
        title={t("mobile:taskFields.dueDate")}
        value={dueDate}
        onPick={(day) =>
          run(() => api.updateDueDate(task.id, day ? toApiDate(day) : null))
        }
      />
      <DatePickerSheet
        visible={picker === "start"}
        onClose={close}
        title={t("mobile:taskFields.startDate")}
        value={task.startDate}
        onPick={(day) =>
          run(() => api.updateStartDate(task.id, day ? toApiDate(day) : null))
        }
      />
      <LabelPickerSheet
        visible={picker === "labels"}
        onClose={close}
        taskId={task.id}
        attached={labels}
        workspaceId={workspaceId}
      />
    </View>
  );
}
