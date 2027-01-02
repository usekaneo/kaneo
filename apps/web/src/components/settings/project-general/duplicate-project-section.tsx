import { CopyIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard } from "@/components/settings/settings-card";
import { SettingsRow } from "@/components/settings/settings-row";
import { SettingsSection } from "@/components/settings/settings-section";
import CreateProjectModal from "@/components/shared/modals/create-project-modal";
import { Button } from "@/components/ui/button";

type Props = {
  projectId: string;
  projectName: string;
  flushPendingSave: () => Promise<boolean>;
};

export function DuplicateProjectSection({
  projectId,
  projectName,
  flushPendingSave,
}: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <SettingsSection title={t("settings:projectGeneral.duplicateTitle")}>
      <SettingsCard>
        <SettingsRow
          icon={<CopyIcon />}
          title={t("settings:projectGeneral.duplicateTitle")}
          description={t("settings:projectGeneral.duplicateDescription")}
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen(true)}
          >
            {t("settings:projectGeneral.duplicateAction")}
          </Button>
        </SettingsRow>
      </SettingsCard>
      <CreateProjectModal
        open={open}
        onClose={() => setOpen(false)}
        duplicateOf={{ projectId, projectName, flushPendingSave }}
      />
    </SettingsSection>
  );
}
