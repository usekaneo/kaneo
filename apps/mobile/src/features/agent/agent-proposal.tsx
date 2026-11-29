import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Txt } from "@/components/text";
import { Button } from "@/components/ui";
import type { AgentProposal as Proposal } from "@/lib/api/agent-types";
import { api } from "@/lib/api/endpoints";
import { useMembers } from "@/lib/hooks";
import { currentLocale } from "@/lib/i18n";
import { PRIORITIES } from "@/lib/style";
import { qk } from "@/lib/query";
import { useColors } from "@/theme";

export function AgentProposal({
  proposal,
  workspaceId,
  busy,
  review,
}: {
  proposal: Proposal;
  workspaceId: string;
  busy: boolean;
  review?: (action: "apply" | "discard" | "undo") => void;
}) {
  const { t } = useTranslation(["mobile"]);
  const c = useColors();
  const { action } = proposal;
  const create = action.type === "task.create" ? action : undefined;
  const patch = action.type === "task.update" ? action.patch : undefined;
  const userId = create ? create.userId : patch?.userId;
  const members = useMembers(userId ? workspaceId : undefined);
  const project = useQuery({
    queryKey: ["agent", workspaceId, "destination", create?.projectId],
    queryFn: () => api.project(create!.projectId),
    enabled: Boolean(create),
  });
  const columns = useQuery({
    queryKey: qk.columns(create?.projectId ?? ""),
    queryFn: () => api.columns(create!.projectId),
    enabled: Boolean(create),
  });
  const column = columns.data?.find(
    (item) => item.id === create?.status || item.slug === create?.status,
  );
  const assignee = members.data?.find((item) => item.id === userId)?.name;
  const title =
    action.type === "task.create"
      ? "mobile:agent.taskCreate"
      : action.type === "task.update"
        ? "mobile:agent.taskUpdate"
        : action.type === "comment.create"
          ? "mobile:agent.comment"
          : "mobile:agent.coding";
  const priority = create?.priority ?? patch?.priority;
  const dueDate = create ? create.dueDate : patch?.dueDate;
  return (
    <View
      style={{
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.hairline,
        backgroundColor: c.surface,
        padding: 12,
        gap: 7,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <Txt weight="semibold">{t(title)}</Txt>
        <Txt variant="meta" tone="muted">
          {t(`mobile:agent.statuses.${proposal.status}`)}
        </Txt>
      </View>
      <Txt variant="bodySm" weight="medium">
        {create?.title ?? proposal.before?.title ?? ""}
      </Txt>
      {patch?.title && <Txt variant="bodySm">{patch.title}</Txt>}
      {create && (
        <Txt variant="bodySm">
          {t("mobile:agent.project")}: {project.data?.name ?? create.projectId}{" "}
          · {t("mobile:agent.status")}: {column?.name ?? create.status}
        </Txt>
      )}
      {priority && (
        <Txt variant="bodySm">
          {t("mobile:agent.priority")}:{" "}
          {PRIORITIES.find((item) => item.value === priority)?.label ??
            priority}
        </Txt>
      )}
      {userId !== undefined && (
        <Txt variant="bodySm">
          {t("mobile:agent.assignee")}:{" "}
          {userId ? (assignee ?? userId) : t("mobile:agent.none")}
        </Txt>
      )}
      {dueDate !== undefined && (
        <Txt variant="bodySm">
          {t("mobile:agent.dueDate")}:{" "}
          {dueDate
            ? new Date(dueDate).toLocaleDateString(currentLocale())
            : t("mobile:agent.none")}
        </Txt>
      )}
      {create?.description && <Txt variant="bodySm">{create.description}</Txt>}
      {action.type === "comment.create" && (
        <Txt variant="bodySm">{action.body}</Txt>
      )}
      {action.type === "code.run" && (
        <Txt variant="bodySm">{t("mobile:agent.codingReview")}</Txt>
      )}
      <Txt variant="bodySm" tone="muted">
        {proposal.reason}
      </Txt>
      {review && proposal.status === "pending" && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button
            size="md"
            kind="secondary"
            label={t("mobile:agent.discard")}
            disabled={busy}
            onPress={() => review("discard")}
          />
          {action.type !== "code.run" && (
            <Button
              size="md"
              label={t("mobile:agent.apply")}
              disabled={
                busy ||
                Boolean(create && (!project.data || !column)) ||
                Boolean(userId && !assignee)
              }
              onPress={() => review("apply")}
            />
          )}
        </View>
      )}
      {review &&
        proposal.status === "applied" &&
        (action.type === "task.update" || action.type === "comment.create") && (
          <Button
            size="md"
            kind="secondary"
            label={t("mobile:agent.undo")}
            disabled={busy}
            onPress={() => review("undo")}
          />
        )}
    </View>
  );
}
