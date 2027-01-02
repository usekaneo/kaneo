import { useTranslation } from "react-i18next";
import { CommentLinkRow } from "@/components/project/code-hosting/comment-link-row";
import { toast } from "@/lib/toast";

type CreateIssuesRowProps = {
  checked: boolean;
  disabled: boolean;
  onSave: (createIssues: boolean) => Promise<unknown>;
};

export function CreateIssuesRow({
  checked,
  disabled,
  onSave,
}: CreateIssuesRowProps) {
  const { t } = useTranslation();

  const toggle = async (next: boolean) => {
    try {
      await onSave(next);
      toast.success(
        next
          ? t("settings:codeHosting.createIssuesEnabled")
          : t("settings:codeHosting.createIssuesDisabled"),
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("common:error.title"),
      );
    }
  };

  return (
    <CommentLinkRow
      title={t("settings:codeHosting.createIssuesTitle")}
      description={t("settings:codeHosting.createIssuesHint")}
      checked={checked}
      disabled={disabled}
      onCheckedChange={toggle}
    />
  );
}
