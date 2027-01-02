import { useQuery } from "@tanstack/react-query";
import { getSavedViews } from "@/fetchers/saved-view";

export function savedViewsQueryKey(projectId: string) {
  return ["saved-views", projectId];
}

export function useSavedViews(projectId: string) {
  return useQuery({
    queryKey: savedViewsQueryKey(projectId),
    queryFn: () => getSavedViews(projectId),
    // Each opening of the menu picks up views saved on another device.
    refetchOnMount: "always",
  });
}
