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
const maintenance = ref === "refs/heads/maintenance/2.50";
if (
  (ref !== "refs/heads/main" && !maintenance) ||
  !/^[0-9a-f]{40}$/.test(source ?? "")
) {
  throw new Error(
    "Publication must use an approved release branch and a full source SHA",
  );
}
const branch = maintenance ? "maintenance/2.50" : "main";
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
  const stable = /^2\.50\.(0|[1-9][0-9]*)$/;
  if (mode === "nightly" || !stable.test(version))
    throw new Error("The maintenance branch can only publish 2.50 patches");
  const patch = BigInt(version.split(".")[2]);
  const baseline = `v2.50.${patch > 0n ? patch - 1n : 0n}`;
  const latest = git("tag", "--list", "v2.50.*", "--sort=-version:refname")
    .split("\n")
    .find((tag) => stable.test(tag.slice(1)));
  if (mode === "planned" && (patch === 0n || latest !== baseline))
    throw new Error("Maintenance releases must advance by one patch");
  if (mode === "promote" && latest !== `v${version}`) {
    throw new Error(
      "Only the newest stable patch can update the 2.50 image tag",
    );
  }
  if (mode === "promote") git("merge-base", "--is-ancestor", source, approved);
  git("merge-base", "--is-ancestor", baseline, approved);
  // These 2.50 fixes also shipped in v2.51.0 before the cutover to main.
  const trusted = [baseline, "0d497e9a6f04198eec918d7b870ffac281685f28"];
  // Check every shared ancestor, including work merged via a side branch.
  const shared = git(
    "merge-base",
    "--all",
    approved,
    "refs/remotes/origin/main",
  );
  for (const sha of shared.split("\n")) {
    if (
      !trusted.some(
        (ref) =>
          spawnSync("git", ["merge-base", "--is-ancestor", sha, ref]).status ===
          0,
      )
    )
      throw new Error(
        "Maintenance patches cannot include unreleased main commits",
      );
  }
}

if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, `source_sha=${approved}\n`);
console.log(`Verified ${mode} publication source: ${approved}`);
