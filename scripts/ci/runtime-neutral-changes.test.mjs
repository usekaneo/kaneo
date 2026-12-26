import test from "node:test";
import assert from "node:assert/strict";
import { areRuntimeNeutralFiles } from "./runtime-neutral-changes.mjs";

test("docs, site pages and sponsor data are runtime-neutral", () => {
  for (const path of [
    "README.md",
    "docs/guide.md",
    "apps/docs/page.mdx",
    "apps/site/index.tsx",
    "apps/site/constants/sponsors.json",
    { filename: "apps/site/page.md", status: "modified" },
  ]) {
    assert.equal(areRuntimeNeutralFiles([path]), true, JSON.stringify(path));
  }
});

test("code, configuration and hidden files are not runtime-neutral", () => {
  for (const path of [
    "package.json",
    "pnpm-lock.yaml",
    "apps/site/package.json",
    "apps/site/bun.lockb",
    "apps/site/pnpm-lock.yaml",
    "apps/site/Dockerfile.kaneo",
    "apps/site/Makefile",
    "apps/docs/nested/tsconfig.test.json",
    "apps/docs/nested/../page.md",
    "apps/docs/nested/other.config.mjs",
    "apps/docs/vite.config.ts",
    "Dockerfile.kaneo",
    ".github/workflows/ci.yml",
    "apps/mobile/page.md",
    "apps/site/constants/other.json",
    "apps/site/data/sponsors.json",
    "apps/site/.npmrc",
    "apps/site/.nvmrc",
    "apps/site/.node-version",
    "apps/site/.env.production",
  ]) {
    assert.equal(areRuntimeNeutralFiles([path]), false, path);
  }
  assert.equal(
    areRuntimeNeutralFiles(["docs/a.md", "apps/api/index.ts"]),
    false,
  );
});

test("missing or unknown evidence is not runtime-neutral", () => {
  for (const files of [
    null,
    [],
    ["docs/a.md", null],
    [{ filename: "apps/site/page.md" }],
    [{ filename: "apps/site/page.md", status: "copied" }],
    [{ filename: "apps/site/new.md", status: "renamed" }],
    [{ filename: "docs/a.md", status: "modified", previous_filename: null }],
  ]) {
    assert.equal(areRuntimeNeutralFiles(files), false, JSON.stringify(files));
  }
});

test("both ends of a rename must be runtime-neutral", () => {
  const rename = (previous_filename) => [
    { filename: "apps/site/new.md", previous_filename, status: "renamed" },
  ];
  assert.equal(areRuntimeNeutralFiles(rename("docs/old.md")), true);
  assert.equal(areRuntimeNeutralFiles(rename("apps/api/old.md")), false);
});
