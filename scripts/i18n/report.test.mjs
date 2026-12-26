import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const catalogs = {
  "i18n/en-US.json": `{
  "web": { "welcome": "Welcome", "taskCount_one": "One task", "taskCount_other": "{{count}} tasks" },
  "mobile": { "home": { "title": "Home" } },
  "site": { "hero": { "title": "Kaneo" } },
  "invitations": { "email": { "subject": "You were invited" } }
}
`,
  "i18n/pl-PL.json": `{
  "web": { "welcome": "Welcome", "taskCount_one": "Jedno zadanie", "taskCount_few": "{{count}} zadania", "taskCount_many": "{{count}} zadań", "taskCount_other": "{{count}} zadania" },
  "mobile": { "home": { "title": "Strona główna" } },
  "site": { "hero": { "title": "Zarządzaj projektami" } },
  "invitations": { "email": { "subject": "Zaproszenie" } }
}
`,
};

async function createFixture(t, webSource) {
  const root = await mkdtemp(path.join(os.tmpdir(), "kaneo-i18n-report-"));
  t.after(() => rm(root, { recursive: true, force: true }));

  const files = {
    ...catalogs,
    "apps/web/src/example.ts": webSource,
    "apps/mobile/src/example.ts": 't("mobile:home.title");',
    "apps/site/lib/hero.ts":
      'import messages from "../../../i18n/en-US.json";\nexport const title = messages.site.hero.title;',
    "apps/api/src/utils/email.ts":
      'import messages from "../../../../i18n/pl-PL.json";\nexport const subject = messages.invitations.email.subject;',
  };
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }

  const scriptsDir = path.join(root, "scripts/i18n");
  await mkdir(scriptsDir, { recursive: true });
  for (const name of ["check.mjs", "report.mjs", "shared.mjs"]) {
    await copyFile(new URL(name, import.meta.url), path.join(scriptsDir, name));
  }
  return root;
}

function runReport(root, ...args) {
  const result = spawnSync(
    process.execPath,
    ["scripts/i18n/report.mjs", ...args],
    {
      cwd: root,
      encoding: "utf8",
    },
  );
  assert.ifError(result.error);
  return result;
}

async function assertCatalogsUnchanged(root) {
  for (const [name, contents] of Object.entries(catalogs)) {
    assert.equal(await readFile(path.join(root, name), "utf8"), contents, name);
  }
}

const webSource = 't("web:welcome");\nt("web:taskCount", { count: 2 });';
const dynamicSource =
  'const key = ["mobile", "home.title"].join(":");\nt(key);';

test("check --fix adds missing keys and still fails for remaining extra keys", async (t) => {
  const root = await createFixture(t, webSource);
  const file = path.join(root, "i18n/pl-PL.json");
  const locale = JSON.parse(catalogs["i18n/pl-PL.json"]);
  delete locale.web.taskCount_few;
  locale.web.unused = "Nie usuwaj";
  await writeFile(file, JSON.stringify(locale));

  const check = () =>
    spawnSync(process.execPath, ["scripts/i18n/check.mjs", "--fix"], {
      cwd: root,
      encoding: "utf8",
    });
  const result = check();
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /web:unused/u);
  const updated = JSON.parse(await readFile(file, "utf8"));
  assert.equal(updated.web.unused, locale.web.unused);
  assert.equal(updated.web.taskCount_few, locale.web.taskCount_other);

  delete updated.web.unused;
  delete updated.web.welcome;
  await writeFile(file, JSON.stringify(updated));
  assert.equal(check().status, 0);
  assert.equal(JSON.parse(await readFile(file, "utf8")).web.welcome, "Welcome");
});

test("reports keys without a detected web reference as advisory", async (t) => {
  const root = await createFixture(t, webSource);
  const result = runReport(root);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.equal(
    result.stdout,
    "Keys with no detected web reference (review only):\n" +
      "  - invitations:email.subject\n" +
      "  - mobile:home.title\n" +
      "  - site:hero.title\n" +
      "Untranslated (still identical to en-US):\n" +
      "  pl-PL: 1\n" +
      "    - web:welcome\n",
  );
  await assertCatalogsUnchanged(root);
});

test("test fixtures do not count as calls in the shipped app", async (t) => {
  const root = await createFixture(t, webSource);
  for (const name of ["example.test.ts", "example.spec.tsx"]) {
    await writeFile(
      path.join(root, "apps/web/src", name),
      't("web:fakeKey"); t("mobile:home.title"); t(testKey);',
    );
  }
  const result = runReport(root);
  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /mobile:home.title/u);
  assert.doesNotMatch(result.stdout, /fakeKey|testKey/u);
});

for (const { name, source, diagnostic } of [
  {
    name: "missing keys",
    source: 't("web:missing");',
    diagnostic: "Missing keys:\n  - web:missing\n",
  },
  {
    name: "dynamic keys",
    source: dynamicSource,
    diagnostic: `Dynamic keys:\n  - ${path.join("apps", "web", "src", "example.ts")}: t(key\n`,
  },
]) {
  test(`reports ${name} with exit status 1`, async (t) => {
    const root = await createFixture(t, `${webSource}\n${source}`);
    const result = runReport(root);

    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stderr, "");
    assert.ok(result.stdout.includes(diagnostic), result.stdout);
    await assertCatalogsUnchanged(root);
  });
}

test("rejects --fix before pruning any catalog", async (t) => {
  for (const source of [webSource, `${webSource}\n${dynamicSource}`]) {
    const root = await createFixture(t, source);
    const result = runReport(root, "--fix");

    await assertCatalogsUnchanged(root);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /--fix is disabled/u);
    assert.match(result.stderr, /pnpm i18n:report/u);
  }
});
