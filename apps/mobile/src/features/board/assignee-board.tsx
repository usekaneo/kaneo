import { useTranslation } from "react-i18next";
import { router } from "expo-router";
import { ChevronDown, ChevronRight, Plus } from "lucide-react-native";
import { ScrollView, View } from "react-native";

import { Avatar, EmptyAvatar } from "@/components/avatar";
import { StatusIcon } from "@/components/icons";
import { ListGroupHeader } from "@/components/rows";
import { EmptyState, Scroll } from "@/components/screen";
import { Txt } from "@/components/text";
import { Touch } from "@/components/ui";
import type { BoardTask, WorkspaceMember } from "@/lib/api/types";
import { formatDueShort, isOverdue, ticketId } from "@/lib/format";
import { STATUS_ARCHIVED } from "@/lib/style";
import { inset, useColors } from "@/theme";

import { UNASSIGNED, type AssigneeLane, type Lane } from "./model";
import { TaskCard } from "./task-card";

export function AssigneeQuickBar({
  members,
  selectedAssignees,
  counts,
  totalCount,
  onClear,
  onToggle,
}: {
  members: WorkspaceMember[];
  selectedAssignees: string[];
  counts: Record<string, number>;
  totalCount: number;
  onClear: () => void;
  onToggle: (id: string) => void;
}) {
  const { t } = useTranslation(["mobile"]);
  const c = useColors();
  const unassignedSelected = selectedAssignees.includes(UNASSIGNED);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, flexShrink: 0, marginTop: 10 }}
      contentContainerStyle={{ gap: 6, paddingRight: 8 }}
    >
      <Touch
        onPress={onClear}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          height: 28,
          paddingHorizontal: 10,
          borderRadius: 14,
          backgroundColor: selectedAssignees.length === 0 ? c.primary : c.fill,
        }}
      >
        <Txt
          variant="caption"
          weight="medium"
          color={selectedAssignees.length === 0 ? c.onPrimary : c.muted}
        >
          {t("mobile:board.allMembers")}
        </Txt>
        <Txt
          variant="caption"
          color={selectedAssignees.length === 0 ? c.onPrimary : c.faint}
        >
          {totalCount}
        </Txt>
      </Touch>
      {members.map((m) => {
        const active = selectedAssignees.includes(m.id);
        return (
          <Touch
            key={m.id}
            onPress={() => onToggle(m.id)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: 28,
              paddingLeft: 4,
              paddingRight: 9,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: active ? c.primary : c.hairline,
              backgroundColor: active ? c.primary : c.card,
            }}
          >
            <Avatar name={m.name} image={m.image} size={20} />
            <Txt
              variant="caption"
              weight="medium"
              color={active ? c.onPrimary : c.ink2}
            >
              {m.name.split(" ")[0]}
            </Txt>
            <Txt variant="caption" color={active ? c.onPrimary : c.faint}>
              {counts[m.id] ?? 0}
            </Txt>
          </Touch>
        );
      })}
      <Touch
        onPress={() => onToggle(UNASSIGNED)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          height: 28,
          paddingLeft: 5,
          paddingRight: 9,
          borderRadius: 14,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: unassignedSelected ? c.primary : c.fillStrong,
          backgroundColor: unassignedSelected ? c.primary : "transparent",
        }}
      >
        <EmptyAvatar size={18} />
        <Txt
          variant="caption"
          weight="medium"
          color={unassignedSelected ? c.onPrimary : c.muted}
        >
          {t("mobile:board.unassigned")}
        </Txt>
        <Txt
          variant="caption"
          color={unassignedSelected ? c.onPrimary : c.faint}
        >
          {counts[UNASSIGNED] ?? 0}
        </Txt>
      </Touch>
    </ScrollView>
  );
}

export function AssigneeSwimlanesView({
  userLanes,
  collapsedAssignees,
  onToggleCollapse,
  width,
  bottom,
  refreshing,
  onRefresh,
  emptyTitle,
  projectId,
  workspaceId,
  slug,
  onOpenTask,
  onQuickTask,
}: {
  userLanes: AssigneeLane[];
  collapsedAssignees: Record<string, boolean>;
  onToggleCollapse: (id: string) => void;
  width: number;
  bottom: number;
  refreshing: boolean;
  onRefresh: () => void;
  emptyTitle: string;
  projectId: string;
  workspaceId: string;
  slug?: string;
  onOpenTask: (task: BoardTask) => void;
  onQuickTask: (task: BoardTask, lane: Lane) => void;
}) {
  const { t } = useTranslation(["mobile"]);
  const c = useColors();

  if (userLanes.length === 0) return <EmptyState title={emptyTitle} />;

  return (
    <Scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={120 + bottom}
      contentContainerStyle={{
        gap: 16,
        paddingTop: 4,
        paddingBottom: 120 + bottom,
      }}
    >
      {userLanes.map((userLane) => {
        const collapsed = Boolean(collapsedAssignees[userLane.id]);
        const assigneeParam = userLane.id === UNASSIGNED ? "" : userLane.id;
        return (
          <View key={userLane.id} style={{ gap: 10 }}>
            <Touch
              onPress={() => onToggleCollapse(userLane.id)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                marginHorizontal: inset,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 10,
                backgroundColor: c.card,
                borderWidth: 1,
                borderColor: c.hairline,
              }}
            >
              {collapsed ? (
                <ChevronRight size={15} color={c.muted} strokeWidth={2} />
              ) : (
                <ChevronDown size={15} color={c.muted} strokeWidth={2} />
              )}
              {!collapsed ? (
                userLane.isUnassigned ? (
                  <EmptyAvatar size={22} />
                ) : (
                  <Avatar
                    name={userLane.name}
                    image={userLane.image}
                    size={22}
                  />
                )
              ) : null}
              <Txt
                variant="bodySm"
                weight="medium"
                numberOfLines={1}
                style={{ flex: 1 }}
              >
                {userLane.name}
              </Txt>
              {!collapsed ? (
                <Txt variant="caption" tone="muted">
                  {userLane.total}
                </Txt>
              ) : null}
            </Touch>
            {!collapsed ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{
                  paddingHorizontal: inset,
                  gap: 12,
                }}
              >
                {userLane.statuses.map((statusLane) => (
                  <View
                    key={`${userLane.id}:${statusLane.status}`}
                    style={{
                      width: Math.min(width - inset * 2 - 48, 300),
                      gap: 8,
                      padding: 10,
                      borderRadius: 12,
                      backgroundColor: c.fill,
                      borderWidth: 1,
                      borderColor: c.hairline,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 2,
                      }}
                    >
                      <StatusIcon
                        status={statusLane.status}
                        icon={statusLane.icon}
                        isFinal={statusLane.isFinal}
                        size={14}
                      />
                      <Txt
                        variant="meta"
                        weight="medium"
                        numberOfLines={1}
                        style={{ flex: 1 }}
                      >
                        {statusLane.name}
                      </Txt>
                      <Txt variant="caption" tone="muted">
                        {statusLane.tasks.length}
                      </Txt>
                    </View>
                    {statusLane.tasks.map((taskItem) => (
                      <TaskCard
                        key={taskItem.id}
                        task={taskItem}
                        projectSlug={slug}
                        isFinal={statusLane.isFinal}
                        onPress={() => onOpenTask(taskItem)}
                        onLongPress={() => onQuickTask(taskItem, statusLane)}
                      />
                    ))}
                    {statusLane.tasks.length === 0 ? (
                      <Txt
                        variant="caption"
                        tone="faint"
                        center
                        style={{ paddingVertical: 12 }}
                      >
                        {t("mobile:board.noTasksInStatus")}
                      </Txt>
                    ) : null}
                    {statusLane.status !== STATUS_ARCHIVED ? (
                      <Touch
                        onPress={() =>
                          router.push({
                            pathname: "/task/new",
                            params: {
                              projectId,
                              workspaceId,
                              status: statusLane.status,
                              ...(assigneeParam
                                ? { assigneeId: assigneeParam }
                                : {}),
                            },
                          })
                        }
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          height: 34,
                          paddingHorizontal: 8,
                        }}
                      >
                        <Plus size={13} color={c.faint} strokeWidth={2} />
                        <Txt variant="caption" tone="faint">
                          {t("mobile:board.addTask")}
                        </Txt>
                      </Touch>
                    ) : null}
                  </View>
                ))}
              </ScrollView>
            ) : null}
          </View>
        );
      })}
    </Scroll>
  );
}

export function AssigneeListView({
  userLanes,
  bottom,
  refreshing,
  onRefresh,
  emptyTitle,
  slug,
  onOpenTask,
  onQuickTask,
}: {
  userLanes: AssigneeLane[];
  bottom: number;
  refreshing: boolean;
  onRefresh: () => void;
  emptyTitle: string;
  slug?: string;
  onOpenTask: (task: BoardTask) => void;
  onQuickTask: (task: BoardTask, lane: Lane) => void;
}) {
  const c = useColors();
  const visibleUsers = userLanes.filter((l) => l.total > 0);
  if (visibleUsers.length === 0) return <EmptyState title={emptyTitle} />;

  return (
    <Scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={120 + bottom}
      style={{
        backgroundColor: c.surface,
        borderTopWidth: 1,
        borderTopColor: c.hairline,
      }}
    >
      {visibleUsers.map((userLane) => (
        <View key={userLane.id}>
          <ListGroupHeader
            title={userLane.name}
            count={userLane.total}
            icon={
              userLane.isUnassigned ? (
                <EmptyAvatar size={18} />
              ) : (
                <Avatar name={userLane.name} image={userLane.image} size={18} />
              )
            }
          />
          {userLane.statuses.flatMap((statusLane) =>
            statusLane.tasks.map((taskItem) => {
              const overdue =
                !statusLane.isFinal && isOverdue(taskItem.dueDate);
              return (
                <Touch
                  key={taskItem.id}
                  onPress={() => onOpenTask(taskItem)}
                  onLongPress={() => onQuickTask(taskItem, statusLane)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    height: 52,
                    paddingHorizontal: inset,
                    borderBottomWidth: 1,
                    borderBottomColor: c.divider,
                  }}
                >
                  <StatusIcon
                    status={statusLane.status}
                    icon={statusLane.icon}
                    isFinal={statusLane.isFinal}
                    size={14}
                  />
                  <Txt
                    variant="mono"
                    color={overdue ? c.danger : c.muted}
                    style={{ width: 56 }}
                  >
                    {ticketId(slug, taskItem.number)}
                  </Txt>
                  <Txt variant="body" numberOfLines={1} style={{ flex: 1 }}>
                    {taskItem.title}
                  </Txt>
                  {overdue ? (
                    <Txt variant="caption" weight="medium" tone="danger">
                      {formatDueShort(taskItem.dueDate)}
                    </Txt>
                  ) : null}
                </Touch>
              );
            }),
          )}
        </View>
      ))}
    </Scroll>
  );
}
