export function isGithubAppSetByEnv() {
  return Boolean(process.env.GITHUB_APP_ID?.trim());
}
