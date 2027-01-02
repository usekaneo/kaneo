const RESOURCE_PATH =
  /^\/(.+?)(?:\/-)?\/(?:pull|pulls|issues|merge_requests|work_items)\/\d+/;

/** The `owner/name` of a GitHub, Gitea or GitLab issue or pull request URL. */
export function getLinkRepository(url: string) {
  if (!URL.canParse(url)) return null;
  const path = new URL(url).pathname.match(RESOURCE_PATH)?.[1];
  return path?.includes("/") ? decodeURIComponent(path) : null;
}
