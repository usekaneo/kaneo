import { getApiUrl } from "@/fetchers/get-api-url";
import { useUserPreferencesStore } from "@/store/user-preferences";

type UseProjectBackground = {
  backgroundVersion?: string | null;
  projectId?: string;
  viewMode?: "list" | "board";
};

export function useProjectBackground({
  backgroundVersion,
  viewMode,
  projectId,
}: UseProjectBackground): string | null {
  const showProjectBackgrounds = useUserPreferencesStore(
    (state) => state.showProjectBackgrounds,
  );
  if (
    !showProjectBackgrounds ||
    !backgroundVersion ||
    viewMode !== "board" ||
    !projectId
  )
    return null;
  return getApiUrl(
    `project/${projectId}/background?v=${encodeURIComponent(backgroundVersion)}`,
  );
}
