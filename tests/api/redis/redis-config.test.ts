import { describe, expect, it } from "vite-plus/test";
import { parseNodeList } from "../../../apps/api/src/redis/index";

describe("parseNodeList", () => {
  it("handles mixed hostnames, IPv4 and IPv6 with extra separators", () => {
    expect(
      parseNodeList(
        ", redis-1:7000 ,,[2001:db8::1]:6380,192.168.1.1:6381, ",
        "REDIS_CLUSTER_NODES",
        6379,
      ),
    ).toEqual([
      { host: "redis-1", port: 7000 },
      { host: "2001:db8::1", port: 6380 },
      { host: "192.168.1.1", port: 6381 },
    ]);
  });

  it("uses the default port for bare and bracketed IPv6", () => {
    expect(parseNodeList("::1,[::2]", "REDIS_CLUSTER_NODES", 6379)).toEqual([
      { host: "::1", port: 6379 },
      { host: "::2", port: 6379 },
    ]);
  });

  describe("error cases", () => {
    it("throws on string with only commas and spaces", () => {
      expect(() => parseNodeList(" , , ", "REDIS_CLUSTER_NODES", 6379)).toThrow(
        "REDIS_CLUSTER_NODES is set but contains no valid entries",
      );
    });

    it.each(["abc", "0", "65536"])("rejects invalid port %s", (port) => {
      expect(() =>
        parseNodeList(`redis-1:${port}`, "REDIS_CLUSTER_NODES", 6379),
      ).toThrow(/port/);
    });

    it("throws on missing closing bracket for IPv6", () => {
      expect(() =>
        parseNodeList("[::1:6379", "REDIS_CLUSTER_NODES", 6379),
      ).toThrow("missing closing bracket for IPv6 address");
    });

    it("throws on unexpected characters after IPv6 closing bracket", () => {
      expect(() =>
        parseNodeList("[::1]abc", "REDIS_CLUSTER_NODES", 6379),
      ).toThrow("unexpected characters after IPv6 address");
    });

    it("throws on empty host with port", () => {
      expect(() => parseNodeList(":6379", "REDIS_CLUSTER_NODES", 6379)).toThrow(
        "host is missing",
      );
    });
  });
});
