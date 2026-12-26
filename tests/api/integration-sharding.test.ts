import { expect, it } from "vite-plus/test";
import { balanceShards } from "../api-integration/sharding/balance-shards";

it("assigns each file once and separates the largest suites in any input order", () => {
  const files = [
    { path: "a", bytes: 100_000 },
    { path: "b", bytes: 90_000 },
    { path: "c", bytes: 1_000 },
    { path: "d", bytes: 1_000 },
  ];
  const shards = balanceShards(files, 2);
  expect(balanceShards([...files].reverse(), 2)).toEqual(shards);
  expect(
    shards
      .flat()
      .map((file) => file.path)
      .sort(),
  ).toEqual(["a", "b", "c", "d"]);
  expect(
    shards.map((shard) => shard.filter((file) => file.bytes >= 90_000).length),
  ).toEqual([1, 1]);
});
