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

const version = process.argv[2] ?? "";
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
  !latestTag.startsWith("v") ||
  !stableVersion.test(latest)
)
  throw new Error("Expected a release branch and stable release versions");

const [major, minor] = version.split(".");
const publishLatest = branch.line
  ? branch.line === latest.split(".").slice(0, 2).join(".") &&
    isNewer(version, latest)
  : isNewer(version, latest);
if (!branch.line && !publishLatest)
  throw new Error("A main release must advance the latest stable version");

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const latestMajor = latestStableTag(git, `v${major}.*`);
const publishMajor = !latestMajor || isNewer(version, latestMajor.slice(1));
appendFileSync(
  process.env.GITHUB_OUTPUT,
  `latest=${publishLatest}\nmajor=${publishMajor ? major : ""}\nminor=${major}.${minor}\n`,
);
