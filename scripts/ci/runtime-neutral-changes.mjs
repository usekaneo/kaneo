const configName =
  /(^|\/)(bun\.lockb|Dockerfile(?:\.[^/]*)?|Makefile|[^/]*\.config\.[^/]+|[^/]*\.(?:ya?ml|toml|json|lock))$/i;
const statuses = new Set(["added", "modified", "removed", "renamed"]);

function isRuntimeNeutralPath(path) {
  if (typeof path !== "string" || !path || path.startsWith("/")) return false;
  if (path.split("/").some((segment) => segment.startsWith("."))) return false;
  if (configName.test(path) && path !== "apps/site/constants/sponsors.json")
    return false;
  return (
    path === "README.md" || /^(docs|apps\/docs|apps\/site)\/[^/].*$/.test(path)
  );
}

export function areRuntimeNeutralFiles(files) {
  if (!Array.isArray(files) || files.length === 0) return false;
  for (const file of files) {
    if (typeof file === "string") {
      if (!isRuntimeNeutralPath(file)) return false;
      continue;
    }
    if (
      !file ||
      typeof file !== "object" ||
      !statuses.has(file.status) ||
      !isRuntimeNeutralPath(file.filename)
    )
      return false;
    if (
      (file.status === "renamed" || file.previous_filename !== undefined) &&
      !isRuntimeNeutralPath(file.previous_filename)
    )
      return false;
  }
  return true;
}
