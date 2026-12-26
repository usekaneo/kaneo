import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { useLocalDay, useLatestMidnight } from "./use-local-day";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("useLocalDay", () => {
  it("keeps a Greenland midnight independent of a simultaneous change in Berlin", () => {
    vi.stubEnv("TZ", "Europe/Berlin");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-29T00:59:59Z"));
    const zones = ["America/Nuuk"];
    const { result } = renderHook(() => useLatestMidnight(zones));
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current).toBe(Date.parse("2026-03-29T01:00:00Z"));
  });

  it.each([
    ["America/Nuuk", "2026-03-28T01:59:59Z", "2026-03-28T02:00:00Z"],
    ["America/Havana", "2026-11-01T03:59:59Z", "2026-11-01T04:00:00Z"],
    ["America/Santiago", "2026-09-06T03:59:59Z", "2026-09-06T04:00:00Z"],
  ])(
    "wakes at the first instant of the due day in %s",
    (zone, before, midnight) => {
      vi.stubEnv("TZ", "America/Los_Angeles");
      vi.useFakeTimers();
      vi.setSystemTime(new Date(before));
      const zones = [zone];
      const { result } = renderHook(() => useLatestMidnight(zones));
      act(() => vi.advanceTimersByTime(1000));
      expect(result.current).toBe(Date.parse(midnight));
    },
  );

  it("shares timers across cards and updates groups when any active zone rolls over", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-09T03:59:59Z"));
    const zones = ["America/New_York", "America/Los_Angeles"];
    const group = renderHook(() => useLatestMidnight(zones));
    const card = renderHook(() => useLocalDay(zones[0]));
    expect(vi.getTimerCount()).toBe(2);
    expect(card.result.current).toBe(new Date(2026, 2, 8).getTime());
    act(() => vi.advanceTimersByTime(1000));
    expect(group.result.current).toBe(Date.parse("2026-03-09T04:00:00Z"));
    expect(card.result.current).toBe(new Date(2026, 2, 9).getTime());
    group.unmount();
    expect(vi.getTimerCount()).toBe(1);
    card.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("advances at local midnight without task data changing", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2030, 0, 1, 23, 59, 59));
    const { result } = renderHook(useLocalDay);
    expect(result.current).toBe(new Date(2030, 0, 1).getTime());
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current).toBe(new Date(2030, 0, 2).getTime());
    act(() => vi.advanceTimersByTime(24 * 60 * 60 * 1000));
    expect(result.current).toBe(new Date(2030, 0, 3).getTime());
  });

  it("catches up when a suspended tab regains focus and clears its timer", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2030, 0, 1, 12));
    const { result, unmount } = renderHook(useLocalDay);
    vi.setSystemTime(new Date(2030, 0, 4, 12));
    act(() => window.dispatchEvent(new Event("focus")));
    expect(result.current).toBe(new Date(2030, 0, 4).getTime());
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
