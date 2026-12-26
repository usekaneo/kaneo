import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { IntegrationCheckLine } from "./integration-check-line";
import { IntegrationPanelSection } from "./integration-panel-section";

type IntegrationLoadErrorProps = {
  message?: string;
  retrying?: boolean;
  onRetry: () => void;
};

export function IntegrationLoadError({
  message,
  retrying,
  onRetry,
}: IntegrationLoadErrorProps) {
  const { t } = useTranslation();
  return (
    <IntegrationPanelSection>
      <IntegrationCheckLine
        tone="destructive"
        action={
          <Button
            type="button"
            disabled={retrying}
            variant="outline"
            size="sm"
            onClick={onRetry}
          >
            {t("settings:projectIntegrations.retry")}
          </Button>
        }
      >
        {message || t("settings:projectIntegrations.loadError")}
      </IntegrationCheckLine>
    </IntegrationPanelSection>
  );
}
