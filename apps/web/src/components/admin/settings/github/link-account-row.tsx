import { useTranslation } from "react-i18next";
import { GithubLinkAccountButton } from "@/components/project/github-integration/github-link-account-button";
import { SettingsRow } from "@/components/settings/settings-row";

type LinkAccountRowProps = { linked: boolean };

export function LinkAccountRow({ linked }: LinkAccountRowProps) {
  const { t } = useTranslation();

  return (
    <SettingsRow
      stack
      title={t("settings:adminGithub.yourAccount")}
      description={
        linked
          ? t("settings:githubIntegration.linked")
          : t("settings:adminGithub.linkDescription")
      }
    >
      {linked ? null : <GithubLinkAccountButton />}
    </SettingsRow>
  );
}
