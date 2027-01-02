import {
  checkPlugins,
  findKaneoVersion,
  loadDeclaredPlugins,
  OFFICIAL_PLUGINS,
} from "@kaneo/plugin-loader";
import { expect, it } from "vite-plus/test";

it("keeps every built-in plugin compatible with the next major version", async () => {
  const major = Number(findKaneoVersion(import.meta.dirname)?.split(".")[0]);
  expect(major).toBeGreaterThan(0);
  const { descriptors, official } = await loadDeclaredPlugins(null, {
    officialBaseDir: import.meta.dirname,
  });

  for (const kaneoVersion of [`${major + 1}.0.0-beta.1`, `${major + 1}.0.0`]) {
    const results = await checkPlugins(descriptors, {
      configPath: "kaneo.config.ts",
      kaneoVersion,
      official,
    });
    expect(results).toMatchObject(
      OFFICIAL_PLUGINS.map(({ packageName }) => ({ ok: true, packageName })),
    );
  }
});
