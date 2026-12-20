import { execFileSync } from "node:child_process";

// Recheck at each publication. A retry can outlive the release it planned.
const [tag, phase] = process.argv.slice(2);
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: "utf8" }).trim();
const releases = run(
  "git",
  "ls-remote",
  "--refs",
  "--tags",
  "--sort=-version:refname",
  "origin",
  "v*",
)
  .split("\n")
  .map((line) => line.split("\trefs/tags/")[1])
  .filter((name) => /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(name));
if (!tag || releases.find((name) => name.startsWith("v2.53.")) !== tag)
  throw new Error("Only the newest stable 2.53 patch can be published");

const current = run(
  "gh",
  "api",
  `repos/${process.env.GITHUB_REPOSITORY}/releases/latest`,
  "--jq",
  ".tag_name",
);
const latest =
  phase === "promote"
    ? current === tag
    : /^v2\.53\.(0|[1-9]\d*)$/.test(current) &&
      BigInt(current.split(".")[2]) < BigInt(tag.split(".")[2]);
console.log(releases[0] === tag && latest);
