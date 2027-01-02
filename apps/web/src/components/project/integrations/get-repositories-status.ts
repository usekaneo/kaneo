import {
  getIntegrationStatus,
  type IntegrationStatus,
} from "@/components/project/integrations/get-integration-status";

type RepositoriesQuery<Repository> = {
  status: "pending" | "error" | "success";
  data: Repository[] | undefined;
};

/** One status for a provider: connected while any of its repositories is active. */
export function getRepositoriesStatus<
  Repository extends { isActive: boolean | null },
>(
  { status, data }: RepositoriesQuery<Repository>,
  getName: (repository: Repository) => string,
): IntegrationStatus {
  return getIntegrationStatus({
    queryStatus: status,
    hasData: data !== undefined,
    configured: Boolean(data?.length),
    isActive: data?.some((repository) => repository.isActive),
    detail: data?.map(getName).join(", "),
  });
}
