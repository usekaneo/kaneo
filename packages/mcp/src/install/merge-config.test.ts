import { describe, expect, it } from "vite-plus/test";
import { mergeMcpServerEntry } from "./merge-config.js";

const entry = { command: "/usr/bin/node", args: ["/app/index.js"] };

describe("mergeMcpServerEntry", () => {
  it("creates mcpServers when there is no config file", () => {
    const out = mergeMcpServerEntry(null, "kaneo", entry);
    expect(JSON.parse(out)).toEqual({ mcpServers: { kaneo: entry } });
  });

  it("rejects an empty existing file as invalid JSON", () => {
    expect(() => mergeMcpServerEntry("", "kaneo", entry)).toThrow(
      "Existing MCP config is not valid JSON",
    );
  });

  it("merges without removing other servers or top-level keys", () => {
    const other = { command: "x", args: ["y"] };
    const existing = JSON.stringify({ other: true, mcpServers: { other } });
    const kaneo = { ...entry, env: { KANEO_API_URL: "http://localhost:1337" } };
    expect(JSON.parse(mergeMcpServerEntry(existing, "kaneo", kaneo))).toEqual({
      other: true,
      mcpServers: { other, kaneo },
    });
  });
});
