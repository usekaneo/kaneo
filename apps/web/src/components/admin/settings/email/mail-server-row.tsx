import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings/settings-row";
import { Button } from "@/components/ui/button";
import { deleteAdminEmailSettings } from "@/fetchers/admin/delete-admin-email-settings";
import type { SavedAdminEmail } from "@/fetchers/admin/email-settings-types";
import useAdminEmailMutation from "@/hooks/mutations/admin/use-admin-email-mutation";
import { ConfirmDialog } from "./confirm-dialog";
import { MailServerDialog } from "./mail-server-dialog";

type MailServerRowProps = {
  saved: SavedAdminEmail | null;
  verificationRequired: boolean;
};

export function MailServerRow({
  saved,
  verificationRequired,
}: MailServerRowProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const remove = useAdminEmailMutation<void>(deleteAdminEmailSettings);

  return (
    <SettingsRow
      stack
      title={t("settings:adminEmail.server")}
      description={
        <>
          {saved
            ? `${saved.host}:${saved.port} · ${saved.from}`
            : t("settings:adminEmail.notSetUp")}
          {verificationRequired ? (
            <p>{t("settings:adminEmail.verificationLock")}</p>
          ) : null}
        </>
      }
    >
      {saved ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={verificationRequired || remove.isPending}
          onClick={() => setRemoving(true)}
        >
          {t("settings:adminEmail.remove")}
        </Button>
      ) : null}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={verificationRequired || remove.isPending}
        onClick={() => setEditing(true)}
      >
        {saved ? t("settings:adminEmail.edit") : t("settings:adminEmail.setUp")}
      </Button>
      {editing ? (
        <MailServerDialog saved={saved} onClose={() => setEditing(false)} />
      ) : null}
      <ConfirmDialog
        destructive
        open={removing}
        title={t("settings:adminEmail.removeTitle")}
        description={t("settings:adminEmail.removeDescription")}
        action={t("settings:adminEmail.remove")}
        onConfirm={() => remove.mutate()}
        onOpenChange={setRemoving}
      />
    </SettingsRow>
  );
}
