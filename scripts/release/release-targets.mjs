import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import {
  latestStableTag,
  releaseBranch,
  stableVersion,
} from "./release-branch.mjs";

function isNewer(candidate, previous) {
  const parts = candidate.split(".").map(BigInt);
  const oldParts = previous.split(".").map(BigInt);
  const difference = parts.findIndex((part, index) => part !== oldParts[index]);
  return difference !== -1 && parts[difference] > oldParts[difference];
}

const [, , version = "", mode] = process.argv;
const branch = releaseBranch(process.env.GITHUB_REF);
const latestTag = execFileSync(
  "gh",
  [
    "api",
    `repos/${process.env.GITHUB_REPOSITORY}/releases/latest`,
    "--jq",
    ".tag_name",
  ],
  { encoding: "utf8" },
).trim();
const latest = latestTag.slice(1);
if (
  !branch ||
  !stableVersion.test(version) ||
  (branch.line && !version.startsWith(`${branch.line}.`)) ||
  !latestTag.startsWith("v") ||
  !stableVersion.test(latest)
)
  throw new Error("Expected a release branch and stable release versions");

const [major, minor] = version.split(".");
const line = `${major}.${minor}`;
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const latestMajor = latestStableTag(git, `v${major}.*`);
const tag = `v${version}`;

if (mode === "--promote") {
  // A retried job can run after a newer patch has already moved the aliases.
  if (latestStableTag(git, `v${line}.*`) !== tag) {
    console.log(`Skipping superseded image aliases for ${tag}`);
    process.exit(0);
  }
  writeTargets(tag === latestTag, tag === latestMajor);
} else {
  const publishLatest =
    (!branch.line || latest.startsWith(`${line}.`)) && isNewer(version, latest);
  if (!branch.line && !publishLatest)
    throw new Error("A main release must advance the latest stable version");
  writeTargets(
    publishLatest,
    !latestMajor || isNewer(version, latestMajor.slice(1)),
  );
}

function writeTargets(publishLatest, publishMajor) {
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `latest=${publishLatest}\nmajor=${publishMajor ? major : ""}\nminor=${line}\n`,
  );
}
