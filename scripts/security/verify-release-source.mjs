import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";

// Run from the workflow's release branch checkout BEFORE checking out a release
// tag. Never execute verification code taken from an unverified tag.
const [mode, version = ""] = process.argv.slice(2);
const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const source = process.env.GITHUB_SHA;
const ref = process.env.GITHUB_REF;
const maintenance = ref === "refs/heads/maintenance/2.53";
if (
  (ref !== "refs/heads/main" && !maintenance) ||
  !/^[0-9a-f]{40}$/.test(source ?? "")
) {
  throw new Error(
    "Publication must use an approved release branch and a full source SHA",
  );
}
const branch = maintenance ? "maintenance/2.53" : "main";
const remoteRef = `refs/remotes/origin/${branch}`;
if (git("rev-parse", "HEAD") !== source)
  throw new Error("Checkout does not match the workflow source");
git("merge-base", "--is-ancestor", source, remoteRef);

let approved = source;
if (mode === "nightly") {
  if (version !== "")
    throw new Error("Nightly builds cannot claim a release version");
} else if (
  mode === "planned" ||
  mode === "released" ||
  (maintenance && mode === "promote")
) {
  execFileSync(
    process.execPath,
    ["scripts/security/validate-release-version.mjs", version, "--new-version"],
    { stdio: "inherit" },
  );
  const tag = `refs/tags/v${version}`;
  if (mode === "planned") {
    if (git("rev-parse", remoteRef) !== source) {
      throw new Error(
        `Release branch ${branch} advanced since planning; start a new release run`,
      );
    }
    let exists = false;
    try {
      git("rev-parse", "--verify", tag);
      exists = true;
    } catch {}
    if (exists) throw new Error("The planned release tag already exists");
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

if (maintenance) {
  const stable = /^2\.53\.(0|[1-9][0-9]*)$/;
  if (mode === "nightly" || !stable.test(version))
    throw new Error("The maintenance branch can only publish 2.53 patches");
  const patch = BigInt(version.split(".")[2]);
  const baseline = `v2.53.${patch > 0n ? patch - 1n : 0n}`;
  const latest = git("tag", "--list", "v2.53.*", "--sort=-version:refname")
    .split("\n")
    .find((tag) => stable.test(tag.slice(1)));
  if (mode === "planned" && (patch === 0n || latest !== baseline))
    throw new Error("Maintenance releases must advance by one patch");
  if (mode === "promote" && latest !== `v${version}`) {
    throw new Error(
      "Only the newest stable patch can update the 2.53 image tag",
    );
  }
  if (mode === "promote") git("merge-base", "--is-ancestor", source, approved);
  git("merge-base", "--is-ancestor", baseline, approved);
  // Check every shared ancestor, including work merged via a side branch.
  const shared = git(
    "merge-base",
    "--all",
    approved,
    "refs/remotes/origin/main",
  ).split("\n");
  if (git("rev-list", "--max-count=1", ...shared, `^${baseline}`))
    throw new Error(
      "Maintenance patches cannot include unreleased main commits",
    );
}

// Backports can renumber migrations without changing the tables they create.
function hasPluginSchema(commit) {
  const result = spawnSync("git", [
    "grep",
    "-qiE",
    "workspace_plugin|plugin_storage",
    commit,
    "--",
    "apps/api/drizzle/*.sql",
    "apps/api/src/database/schema.ts",
  ]);
  if (result.status === 1) return false;
  if (result.status === 0) return true;
  throw new Error("Could not verify the maintenance database schema");
}

if (
  maintenance &&
  (git(
    "ls-tree",
    "--name-only",
    approved,
    "--",
    "packages/plugin-sdk",
    "packages/plugin-loader",
    "apps/api/src/plugin-host",
    "packages/config",
    "plugins",
    "catalog",
  ) ||
    hasPluginSchema(approved))
) {
  throw new Error("The beta plugin system cannot ship in 2.53");
}

if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, `source_sha=${approved}\n`);
console.log(`Verified ${mode} publication source: ${approved}`);
