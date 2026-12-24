export type SizedFile = { path: string; bytes: number };

// Importing the API costs every file about as much as this many bytes of tests.
const FILE_OVERHEAD_BYTES = 15_000;

/** Assigns every file to exactly one shard, spreading the large ones evenly. */
export function balanceShards<T extends SizedFile>(files: T[], count: number) {
  const shards = Array.from({ length: count }, () => ({
    weight: 0,
    files: [] as T[],
  }));
  // Every runner must reach the same result, so break ties by path.
  const largestFirst = [...files].sort(
    (a, b) => b.bytes - a.bytes || (a.path < b.path ? -1 : 1),
  );
  for (const file of largestFirst) {
    const lightest = shards.reduce((least, shard) =>
      shard.weight < least.weight ? shard : least,
    );
    lightest.files.push(file);
    lightest.weight += file.bytes + FILE_OVERHEAD_BYTES;
  }
  return shards.map((shard) => shard.files);
}
