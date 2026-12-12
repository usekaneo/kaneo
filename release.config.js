import { releaseBranch } from "./scripts/release/release-branch.mjs";

const branch = releaseBranch(process.env.GITHUB_REF) ?? { name: "main" };

// RELEASE_TYPE forces the bump instead of deriving it from the commits.
const forced = process.env.RELEASE_TYPE;
const forcedBump = forced && forced !== "auto" ? forced : null;

export default {
  branches: [branch.name],
  plugins: [
    forcedBump
      ? { analyzeCommits: () => forcedBump }
      : [
          "@semantic-release/commit-analyzer",
          { preset: "conventionalcommits" },
        ],

    "./scripts/release/notes.mjs",

    [
      "@semantic-release/exec",
      {
        verifyReleaseCmd:
          "node scripts/release/emit-version.mjs ${nextRelease.version}",
        prepareCmd:
          "node scripts/release/apply-version.mjs ${nextRelease.version}",
      },
    ],

    ["@semantic-release/changelog", { changelogFile: "CHANGELOG.md" }],

    [
      "@semantic-release/git",
      {
        assets: [
          "CHANGELOG.md",
          "package.json",
          "packages/config/package.json",
          "packages/plugin-sdk/package.json",
          "charts/kaneo/Chart.yaml",
        ],
        message:
          "chore(release): v${nextRelease.version} [skip ci]\n\n${nextRelease.notes}",
      },
    ],

    branch.line
      ? "./scripts/release/publish-maintenance.mjs"
      : "@semantic-release/github",
  ],
};
