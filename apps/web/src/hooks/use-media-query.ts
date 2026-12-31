import { useCallback, useMemo, useSyncExternalStore } from "react";

export const MOBILE_QUERY = "(max-width: 767px)";

export function useMediaQuery(query: string | null) {
  const media = useMemo(
    () =>
      query && typeof window.matchMedia === "function"
        ? window.matchMedia(query)
        : null,
    [query],
  );
  const subscribe = useCallback(
    (onChange: () => void) => {
      media?.addEventListener("change", onChange);
      return () => media?.removeEventListener("change", onChange);
    },
    [media],
  );
  return useSyncExternalStore(
    subscribe,
    () => media?.matches ?? false,
    () => false,
  );
}
