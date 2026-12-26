import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import {
  isRedisConfigured,
  resolveRedisMode,
} from "../../../apps/api/src/redis/index";

describe("resolveRedisMode priority resolution", () => {
  beforeEach(() => {
    for (const key of [
      "REDIS_URL",
      "REDIS_SENTINELS",
      "REDIS_CLUSTER_NODES",
      "REDIS_PASSWORD",
      "REDIS_SENTINEL_MASTER_NAME",
      "REDIS_SENTINEL_PASSWORD",
      "REDIS_SENTINEL_TLS",
    ])
      vi.stubEnv(key, undefined);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("selects Cluster mode when REDIS_CLUSTER_NODES is set (highest priority)", () => {
    vi.stubEnv("REDIS_CLUSTER_NODES", "node-1:7000,node-2");
    expect(isRedisConfigured()).toBe(true);
    vi.stubEnv("REDIS_PASSWORD", "clusterpass");
    vi.stubEnv("REDIS_SENTINELS", "sentinel-1:26379");
    vi.stubEnv("REDIS_URL", "redis://localhost:6379");

    const result = resolveRedisMode();

    expect(result).toEqual({
      mode: "cluster",
      nodes: [
        { host: "node-1", port: 7000 },
        { host: "node-2", port: 6379 },
      ],
      password: "clusterpass",
    });
  });

  it("selects Sentinel mode when REDIS_SENTINELS is set (no cluster)", () => {
    vi.stubEnv("REDIS_SENTINELS", "sentinel-1,sentinel-2:26379");
    expect(isRedisConfigured()).toBe(true);
    vi.stubEnv("REDIS_URL", "redis://localhost:6379");
    vi.stubEnv("REDIS_SENTINEL_MASTER_NAME", "custom-master");
    vi.stubEnv("REDIS_SENTINEL_TLS", "false");
    vi.stubEnv("REDIS_PASSWORD", "secret");

    const result = resolveRedisMode();

    expect(result).toEqual({
      mode: "sentinel",
      sentinels: [
        { host: "sentinel-1", port: 26379 },
        { host: "sentinel-2", port: 26379 },
      ],
      name: "custom-master",
      password: "secret",
      sentinelPassword: undefined,
      enableTLSForSentinelMode: false,
    });
  });

  it("selects Standalone mode when only REDIS_URL is set (lowest priority)", () => {
    vi.stubEnv("REDIS_URL", "redis://localhost:6379");
    expect(isRedisConfigured()).toBe(true);

    expect(resolveRedisMode()).toEqual({
      mode: "standalone",
      url: "redis://localhost:6379",
    });
  });

  it("throws when no Redis configuration is provided", () => {
    expect(isRedisConfigured()).toBe(false);
    expect(() => resolveRedisMode()).toThrow(
      "REDIS_URL, REDIS_SENTINELS, or REDIS_CLUSTER_NODES must be set",
    );
  });

  it("passes sentinel-specific options correctly", () => {
    vi.stubEnv("REDIS_SENTINELS", "sentinel-1:26379");
    vi.stubEnv("REDIS_PASSWORD", "datapass");
    vi.stubEnv("REDIS_SENTINEL_PASSWORD", "sentinelpass");
    vi.stubEnv("REDIS_SENTINEL_TLS", "true");

    const result = resolveRedisMode();

    expect(result).toEqual(
      expect.objectContaining({
        mode: "sentinel",
        name: "mymaster",
        password: "datapass",
        sentinelPassword: "sentinelpass",
        enableTLSForSentinelMode: true,
      }),
    );
  });
});
