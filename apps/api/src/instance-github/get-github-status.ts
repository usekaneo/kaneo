import { isGithubSsoConfigured } from "../utils/github-sso-env";
import { getSavedGithubApp } from "./get-saved-github-app";

export type GithubStatus = {
  /** Whether people can link a GitHub account to connect repositories. */
  linking: boolean;
  /**
   * Whether GitHub is offered for sign-in. A saved App only allows linking
   * until an administrator turns sign-in on.
   */
  signIn: boolean;
};

export async function getGithubStatus(): Promise<GithubStatus> {
  if (isGithubSsoConfigured()) return { linking: true, signIn: true };
  const saved = await getSavedGithubApp();
  return { linking: saved !== null, signIn: saved?.signInEnabled ?? false };
}
