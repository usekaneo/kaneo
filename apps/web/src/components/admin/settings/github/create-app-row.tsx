import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings/settings-row";
import { Button } from "@/components/ui/button";
import { CreateAppDialog } from "./create-app-dialog";

type CreateAppRowProps = { publicUrl: boolean };

export function CreateAppRow({ publicUrl }: CreateAppRowProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <SettingsRow
      stack
      title={t("settings:adminGithub.app")}
      description={
        publicUrl
          ? t("settings:adminGithub.notSetUp")
          : t("settings:adminGithub.needsPublicUrl")
      }
    >
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!publicUrl}
        onClick={() => setOpen(true)}
      >
        {t("settings:adminGithub.create")}
      </Button>
      {open ? <CreateAppDialog onClose={() => setOpen(false)} /> : null}
    </SettingsRow>
  );
}
