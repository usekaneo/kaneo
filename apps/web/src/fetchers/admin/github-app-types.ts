import type { getAdminGithubApp } from "./get-admin-github-app";

export type AdminGithubAppSettings = Awaited<
  ReturnType<typeof getAdminGithubApp>
>;
export type AdminGithubApp = NonNullable<AdminGithubAppSettings["app"]>;

export type GithubAppSetupValues = {
  organization: string | null;
  allowOtherAccounts: boolean;
};
