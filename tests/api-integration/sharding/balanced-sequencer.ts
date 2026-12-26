import { statSync } from "node:fs";
import { relative } from "node:path";
import { BaseSequencer, type TestSpecification } from "vite-plus/test/node";
import { balanceShards } from "./balance-shards";

/**
 * Vitest gives each shard the same number of files, which left one CI runner
 * with twice the work of another. Balance by file size instead.
 */
export class BalancedSequencer extends BaseSequencer {
  override async shard(specs: TestSpecification[]) {
    const { root, shard } = this.ctx.config;
    if (!shard) return specs;
    const files = specs.map((spec) => ({
      spec,
      path: relative(root, spec.moduleId),
      bytes: statSync(spec.moduleId).size,
    }));
    const selected = balanceShards(files, shard.count)[shard.index - 1] ?? [];
    return selected.map(({ spec }) => spec);
  }
}
