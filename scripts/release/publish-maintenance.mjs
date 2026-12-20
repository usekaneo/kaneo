import { execFileSync } from "node:child_process";

// semantic-release treats the sole configured branch as the default release
// branch. Keep GitHub's latest release on the current line.
export function publish(_, { nextRelease, env }) {
  const { gitTag, notes } = nextRelease;
  const url = execFileSync(
    "gh",
    [
      "release",
      "create",
      gitTag,
      "--repo",
      env.GITHUB_REPOSITORY,
      "--verify-tag",
      "--title",
      gitTag,
      "--notes-file",
      "-",
      "--latest=false",
    ],
    {
      input: notes,
      encoding: "utf8",
      env: { ...env, GH_TOKEN: env.GITHUB_TOKEN },
    },
  ).trim();
  return { name: "GitHub release", url };
}
