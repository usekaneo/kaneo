import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { describe, expect, it, onTestFinished } from "vite-plus/test";
import packageJson from "../../package.json" with { type: "json" };
import { runCli } from "./run-cli.js";

async function tempFolder() {
  const folder = await mkdtemp(join(tmpdir(), "kaneo-plugin-cli-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

async function run(argv: string[], cwd: string, isTTY = false) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const code = await Effect.runPromise(
    runCli(
      argv,
      { env: {}, cwd, stdout: { isTTY }, stderr: { isTTY } },
      {
        out: (text) => void stdout.push(text),
        err: (text) => void stderr.push(text),
      },
    ),
  );
  return { code, stdout: stdout.join(""), stderr: stderr.join("") };
}

describe("kaneo-plugin", () => {
  it("prints help for the build command", async () => {
    const result = await run(["build", "--help"], await tempFolder());
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("kaneo-plugin build [flags]");
    expect(result.stdout).toContain("--watch, -w");
  });

  it("prints the version as JSON when stdout is not a terminal", async () => {
    const result = await run(["--version"], await tempFolder());
    expect(result).toEqual({
      code: 0,
      stdout: `${JSON.stringify({ name: "kaneo-plugin", version: packageJson.version })}\n`,
      stderr: "",
    });
  });

  it("reports a missing package.json as the JSON error contract", async () => {
    const folder = await tempFolder();
    const result = await run(["build"], folder);
    expect(result.code).toBe(1);
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toEqual({
      error: expect.stringContaining(`No package.json in ${folder}`),
    });
  });

  it("reports an unknown flag and its help hint on terminal stderr", async () => {
    const result = await run(["build", "--bogus"], await tempFolder(), true);
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("\u001b[31merror:");
    expect(result.stderr).toContain("--bogus");
    expect(result.stderr).toContain("kaneo-plugin build --help");
  });

  it("describes the built plugin as one JSON object", async () => {
    const folder = await tempFolder();
    await mkdir(join(folder, "src"));
    await writeFile(
      join(folder, "package.json"),
      JSON.stringify({
        name: "kaneo-plugin-fixture",
        version: "1.2.3",
        type: "module",
        engines: { kaneo: ">=2.29.0 <3" },
        exports: {
          ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
          "./server": "./dist/server.js",
        },
      }),
    );
    await writeFile(
      join(folder, "src/index.ts"),
      "export default function plugin() {\n  return { id: 'fixture' };\n}\n",
    );
    await writeFile(
      join(folder, "src/server.ts"),
      "export default { routes: [] };\n",
    );

    const result = await run(["build", "--json"], folder, true);
    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
    const built = JSON.parse(result.stdout);
    expect(built.plugin).toEqual({
      id: "kaneo-plugin-fixture",
      name: "kaneo-plugin-fixture",
      packageName: "kaneo-plugin-fixture",
      version: "1.2.3",
      engines: ">=2.29.0 <3",
    });
    expect(built.files).toEqual([
      { path: "dist/index.js", bytes: expect.any(Number) },
      { path: "dist/server.js", bytes: expect.any(Number) },
    ]);
    expect(built.files[1].bytes).toBeGreaterThan(0);
    expect(built.warnings).toEqual([
      expect.stringContaining("typescript is not installed"),
      expect.stringContaining("./dist/index.d.ts"),
    ]);
  }, 60_000);

  it("reports both a missing nested export and colliding plugin CSS", async () => {
    const folder = await tempFolder();
    await mkdir(join(folder, "src"));
    await writeFile(
      join(folder, "package.json"),
      JSON.stringify({
        name: "kaneo-plugin-styled2",
        version: "1.0.0",
        type: "module",
        engines: { kaneo: ">=2.29.0 <3" },
        exports: {
          ".": "./dist/index.js",
          "./web": "./dist/web/index.js",
          "./worker": { import: ["./dist/worker.js"] },
          "./assets/*": "./dist/assets/*",
          "./private": null,
        },
      }),
    );
    await writeFile(
      join(folder, "src/index.ts"),
      "export default function plugin() {\n  return { id: 'styled' };\n}\n",
    );
    await writeFile(
      join(folder, "src/web.ts"),
      'import "./web.css";\nexport default {};\n',
    );
    await writeFile(
      join(folder, "src/web.css"),
      ".hidden { display: none; }\n.styled-card { display: grid; }\n@media (min-width: 48rem) { .md\\:flex { display: flex; } }\n",
    );

    const result = await run(["build", "--json"], folder, true);
    expect(result.code).toBe(1);
    expect(result.stderr).toBe("");
    const { error } = JSON.parse(result.stdout);
    expect(error).toContain("./dist/worker.js");
    expect(error).not.toContain("./assets/*");
    expect(error).not.toContain("./private");
    expect(error).toContain("dist/web/index.css");
    expect(error).toContain(String.raw`.hidden, .md\:flex`);
    expect(error).toContain("prefix(kaneopluginstyled)");
  }, 60_000);
});
