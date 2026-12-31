const number = "(?:0|[1-9][0-9]*)";
const maintenanceRef = new RegExp(
  `^refs/heads/maintenance/(?<line>${number}\\.${number})$`,
);
export const stableVersion = new RegExp(
  `^${number}\\.${number}\\.${number}(?![\\s\\S])`,
);

export function releaseBranch(ref) {
  if (ref === "refs/heads/main") return { name: "main" };
  const match = maintenanceRef.exec(ref);
  if (!match || match[0] !== ref) return null;
  const { line } = match.groups;
  return { name: `maintenance/${line}`, line };
}

export function latestStableTag(git, pattern = "v*") {
  return git("tag", "--list", pattern, "--sort=-version:refname")
    .split("\n")
    .find((tag) => tag.startsWith("v") && stableVersion.test(tag.slice(1)));
}
