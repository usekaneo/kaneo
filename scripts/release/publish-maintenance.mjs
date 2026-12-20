import { execFileSync } from "node:child_process";

// semantic-release treats the sole configured branch as the default release
// branch. Keep GitHub's latest release on the current line.
export function publish(_, { nextRelease, env }) {
  const { gitTag, notes } = nextRelease;
  const options = {
    encoding: "utf8",
    env: { ...env, GH_TOKEN: env.GITHUB_TOKEN },
  };
  const latest = execFileSync(
    process.execPath,
    ["scripts/release/maintenance-latest.mjs", gitTag, "publish"],
    options,
  ).trim();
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
      `--latest=${latest}`,
    ],
    { ...options, input: notes },
  ).trim();
  return { name: "GitHub release", url };
}
