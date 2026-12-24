import { describe, expect, it } from "vite-plus/test";
import { balanceShards } from "../api-integration/sharding/balance-shards";

const files = Array.from({ length: 50 }, (_, index) => ({
  path: `file-${index}.test.ts`,
  bytes: (index % 7) * 10_000 + 1_000,
}));

describe("balanceShards", () => {
  it("runs every file in exactly one shard", () => {
    const paths = balanceShards(files, 6).flatMap((shard) =>
      shard.map(({ path }) => path),
    );
    expect(paths.sort()).toEqual(files.map(({ path }) => path).sort());
  });

  it("gives every runner the same assignment, whatever order it lists files in", () => {
    expect(balanceShards([...files].reverse(), 6)).toEqual(
      balanceShards(files, 6),
    );
  });

  it("does not put the largest files in the same shard", () => {
    const shards = balanceShards(
      [
        { path: "a", bytes: 100_000 },
        { path: "b", bytes: 90_000 },
        { path: "c", bytes: 1_000 },
        { path: "d", bytes: 1_000 },
      ],
      2,
    );
    const holding = (path: string) =>
      shards.findIndex((shard) => shard.some((file) => file.path === path));
    expect(holding("a")).not.toBe(holding("b"));
  });
});
