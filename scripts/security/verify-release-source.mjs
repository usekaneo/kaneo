import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import {
  latestStableTag,
  releaseBranch,
  stableVersion,
} from "../release/release-branch.mjs";

// Run from the workflow's release-branch checkout BEFORE checking out a release
// tag. Never execute verification code taken from an unverified tag.
const [mode, version = ""] = process.argv.slice(2);
const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const source = process.env.GITHUB_SHA;
const branch = releaseBranch(process.env.GITHUB_REF);
if (!branch || !/^[0-9a-f]{40}$/.test(source ?? "")) {
  throw new Error(
    "Publication must use a release-branch workflow with a full source SHA",
  );
}
const remoteRef = `refs/remotes/origin/${branch.name}`;
if (git("rev-parse", "HEAD") !== source)
  throw new Error("Checkout does not match the workflow source");
git("merge-base", "--is-ancestor", source, remoteRef);

if (branch.line) {
  if (
    mode === "nightly" ||
    !stableVersion.test(version) ||
    !version.startsWith(`${branch.line}.`)
  )
    throw new Error(
      `The maintenance branch can only publish the ${branch.line} release line`,
    );
  if (mode === "planned") {
    const baseline = latestStableTag(git, `v${branch.line}.*`);
    if (!baseline)
      throw new Error("Maintenance patches require a published baseline tag");
    git("merge-base", "--is-ancestor", baseline, source);
    const patch = BigInt(baseline.split(".")[2]) + 1n;
    if (version !== `${branch.line}.${patch}`)
      throw new Error("Maintenance releases must advance by one patch");
    // A maintenance tag may be merged into main during a cutover. Reject
    // main's own unreleased commits without rejecting those merged tags.
    const mainCommits = new Set(
      git(
        "rev-list",
        "--first-parent",
        "refs/remotes/origin/main",
        `^${baseline}`,
      )
        .split("\n")
        .filter(Boolean),
    );
    if (
      git("rev-list", source, `^${baseline}`)
        .split("\n")
        .some((sha) => mainCommits.has(sha))
    )
      throw new Error(
        "Maintenance patches cannot include unreleased main commits",
      );
  }
}

let approved = source;
if (mode === "nightly") {
  if (version !== "")
    throw new Error("Nightly builds cannot claim a release version");
} else if (mode === "planned" || mode === "released") {
  execFileSync(
    process.execPath,
    ["scripts/security/validate-release-version.mjs", version, "--new-version"],
    { stdio: "inherit" },
  );
  const tag = `refs/tags/v${version}`;
  if (mode === "planned") {
    if (git("rev-parse", remoteRef) !== source) {
      throw new Error(
        `Release branch ${branch.name} advanced since planning; start a new release run`,
      );
    }
    let exists = false;
    try {
      git("rev-parse", "--verify", tag);
      exists = true;
    } catch {}
    if (exists) {
      if (
        branch.name === "main" &&
        !git("tag", "--merged", source, "--list", `v${version}`)
      )
        throw new Error(
          `v${version} already exists outside main's history. Release patches from its maintenance branch or select minor or major on main.`,
        );
      throw new Error("The planned release tag already exists");
    }
  } else {
    approved = git("rev-parse", "--verify", `${tag}^{commit}`);
    git("merge-base", "--is-ancestor", approved, remoteRef);
    const pkg = JSON.parse(git("show", `${approved}:package.json`));
    const chart = git("show", `${approved}:charts/kaneo/Chart.yaml`);
    const field = (name) =>
      chart.match(
        new RegExp(`^${name}:\\s*["']?([^\\s"']+)["']?\\s*$`, "m"),
      )?.[1];
    if (
      pkg.version !== version ||
      field("version") !== version ||
      field("appVersion") !== version
    ) {
      throw new Error(
        "Release tag, package version and Helm chart versions must agree",
      );
    }
  }
} else {
  throw new Error("Unknown publication source mode");
}

if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, `source_sha=${approved}\n`);
console.log(`Verified ${mode} publication source: ${approved}`);
