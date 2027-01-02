import { getRepositoriesStatus } from "@/components/project/integrations/get-repositories-status";
import useGiteaIntegrations from "@/hooks/queries/gitea-integration/use-gitea-integrations";
import useGithubIntegrations from "@/hooks/queries/github-integration/use-github-integrations";
import useGitlabIntegrations from "@/hooks/queries/gitlab-integration/use-gitlab-integrations";
import { useTangledConnections } from "@/hooks/queries/tangled-integration/use-tangled-connections";

type OwnedRepository = { repositoryOwner: string; repositoryName: string };

const ownedRepositoryName = ({
  repositoryOwner,
  repositoryName,
}: OwnedRepository) => `${repositoryOwner}/${repositoryName}`;

export function useRepositoryStatuses(projectId: string) {
  const github = useGithubIntegrations(projectId);
  const gitea = useGiteaIntegrations(projectId);
  const gitlab = useGitlabIntegrations(projectId);
  const tangled = useTangledConnections(projectId);

  return {
    statuses: {
      tangled: getRepositoriesStatus(tangled, (item) => item.repositoryUrl),
      github: getRepositoriesStatus(github, ownedRepositoryName),
      gitea: getRepositoriesStatus(gitea, ownedRepositoryName),
      gitlab: getRepositoriesStatus(gitlab, (item) => item.projectPath),
    },
    queries: { tangled, github, gitea, gitlab },
  };
}
