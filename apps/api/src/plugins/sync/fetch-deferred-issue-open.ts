import type { GiteaConfig } from "../gitea/config";
import { normalizeGiteaBaseUrl } from "../gitea/config";
import { createGiteaClient } from "../gitea/utils/gitea-api";
import { handleGiteaIssueOpened } from "../gitea/webhooks/issue-opened";
import type { GitHubConfig } from "../github/config";
import { getOriginalGithubIssue } from "../github/services/sync-restored-issue";
import { getVerifiedInstallationOctokit } from "../github/utils/github-app";
import { handleIssueOpened } from "../github/webhooks/issue-opened";
import type { GitlabConfig } from "../gitlab/config";
import { normalizeGitlabBaseUrl, normalizeProjectPath } from "../gitlab/config";
import { createGitlabClient } from "../gitlab/utils/gitlab-api";
import { handleGitlabIssueOpened } from "../gitlab/webhooks/issue-opened";
import { issueSyncFailure } from "./issue-sync-failure";
import type { DeferredOpen } from "./wait-for-issue-creation";

// Always fetch using the verified binding. Reapply the normal inbound rules to
// current provider data, never to a stored payload, footer, or claimed actor.
export async function fetchDeferredIssueOpen(
  integration: { type: string; config: string },
  job: DeferredOpen,
) {
  const { number, integrationId } = job;
  if (integration.type === "github") {
    const config = JSON.parse(integration.config) as GitHubConfig;
    const {
      installationId,
      repositoryId,
      repositoryName: name,
      repositoryOwner: login,
    } = config;
    if (!installationId || !repositoryId)
      throw new Error("Unverified GitHub binding");
    const client = await getVerifiedInstallationOctokit(config, true);
    let issue: Awaited<ReturnType<typeof getOriginalGithubIssue>>;
    try {
      issue = await getOriginalGithubIssue(client, config, number);
    } catch (error) {
      // Private issues can return 404. Even a GitHub 410 can mean the
      // repository disabled issues, so confirm the binding is still usable.
      const failure = issueSyncFailure(error, "read");
      if (failure.status !== 410 || failure.category !== "not_found")
        throw error;
      const { data } = await client.rest.repos.get({
        owner: login,
        repo: name,
        request: { timeout: 10_000 },
      });
      if (data.id !== repositoryId || data.has_issues !== true) throw error;
      return;
    }
    return handleIssueOpened(
      {
        action: "opened",
        installation: { id: installationId },
        repository: {
          id: repositoryId,
          name,
          owner: { login },
          full_name: `${login}/${name}`,
        },
        issue: {
          number,
          title: issue.title,
          state: issue.state,
          html_url: issue.html_url,
          body: issue.body ?? null,
          user: issue.user,
          labels: issue.labels?.map((label) =>
            typeof label === "string"
              ? label
              : { name: label.name, color: label.color ?? undefined },
          ),
        },
      },
      integrationId,
      job,
    );
  }
  if (integration.type === "gitea") {
    const config = JSON.parse(integration.config) as GiteaConfig;
    const { repositoryOwner: login, repositoryName: name } = config;
    const issue = await createGiteaClient(config).getIssue(login, name, number);
    if (issue.pull_request || issue.number !== number) return;
    return handleGiteaIssueOpened(
      {
        action: "opened",
        repository: {
          name,
          owner: { login },
          html_url: `${normalizeGiteaBaseUrl(config.baseUrl)}/${login}/${name}`,
        },
        issue: { ...issue, user: issue.user ?? null },
      },
      integrationId,
      job,
    );
  }
  if (integration.type === "gitlab") {
    const config = JSON.parse(integration.config) as GitlabConfig;
    const path = normalizeProjectPath(config.projectPath);
    const issue = await createGitlabClient(config).getIssue(path, number);
    if (issue.confidential || issue.iid !== number) return;
    return handleGitlabIssueOpened(
      {
        project: {
          name: path.split("/").at(-1)!,
          path_with_namespace: path,
          web_url: `${normalizeGitlabBaseUrl(config.baseUrl)}/${path}`,
        },
        object_attributes: {
          iid: number,
          title: issue.title,
          state: issue.state,
          description: issue.description,
          url: issue.web_url,
        },
        user: issue.author,
        labels: issue.labels?.map((title) => ({ title })),
      },
      integrationId,
      job,
    );
  }
}
