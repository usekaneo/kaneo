import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);
const sdkRequire = createRequire(require.resolve("browserstack-node-sdk"));

test("BrowserStack's archiver retains glob matching and ignore rules after the dependency upgrades", async () => {
  const archive = sdkRequire("archiver")("zip");
  const directory = await mkdtemp(join(tmpdir(), "kaneo-archive-security-"));
  try {
    await mkdir(join(directory, "nested"));
    await mkdir(join(directory, "skip"));
    await writeFile(join(directory, "top.txt"), "one");
    await writeFile(join(directory, "nested", "included.txt"), "two");
    await writeFile(join(directory, "nested", "excluded.log"), "three");
    await writeFile(join(directory, "skip", "ignored.txt"), "four");
    const entries = [];
    archive.on("entry", (entry) => entries.push(entry.name));
    const ended = new Promise((resolve, reject) => {
      archive.on("end", resolve);
      archive.on("error", reject);
    });
    archive.resume();
    archive.glob("**/*.txt", { cwd: directory, ignore: "skip/**" });
    await archive.finalize();
    await ended;
    assert.deepEqual(entries.sort(), ["nested/included.txt", "top.txt"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
