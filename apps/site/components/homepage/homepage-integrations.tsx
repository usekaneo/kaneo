import { IntegrationLink } from "./integration-link";

export function HomepageIntegrations() {
  return (
    <section
      aria-labelledby="integrations-heading"
      className="wrap py-20 md:py-32"
      id="integrations"
    >
      <h2 className="sr-only" id="integrations-heading">
        Integrations
      </h2>
      <p className="display text-[clamp(1.625rem,3.7vw,3.375rem)] text-foreground/45 leading-[1.22]">
        Kaneo syncs issues with{" "}
        <IntegrationLink
          icon="github"
          name="GitHub"
          path="github/setup"
          after=","
        />{" "}
        <IntegrationLink icon="gitlab" name="GitLab" path="gitlab/setup" /> and{" "}
        <IntegrationLink
          icon="gitea"
          name="Gitea"
          path="gitea/setup"
          after="."
        />{" "}
        It links branches from{" "}
        <IntegrationLink name="Tangled" path="tangled/setup" after="." /> It can
        post updates to{" "}
        <IntegrationLink icon="slack" name="Slack" path="slack" after="," />{" "}
        <IntegrationLink
          icon="discord"
          name="Discord"
          path="discord"
          after=","
        />{" "}
        <IntegrationLink
          icon="mattermost"
          name="Mattermost"
          path="mattermost"
        />{" "}
        or{" "}
        <IntegrationLink
          icon="telegram"
          name="Telegram"
          path="telegram"
          after="."
        />{" "}
        For anything else, there are{" "}
        <IntegrationLink name="webhooks" path="outgoing-webhooks" after="." />
      </p>
    </section>
  );
}
