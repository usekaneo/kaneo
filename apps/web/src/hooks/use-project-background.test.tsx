import { renderHook } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { useProjectBackground } from "./use-project-background";

const preferences = vi.hoisted(() => ({ showProjectBackgrounds: true }));

vi.mock("@/store/user-preferences", () => ({
  useUserPreferencesStore: (select: (state: typeof preferences) => boolean) =>
    select(preferences),
}));

describe("useProjectBackground", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test");
    preferences.showProjectBackgrounds = true;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the versioned API URL until backgrounds are hidden", () => {
    const { result, rerender } = renderHook(() =>
      useProjectBackground({
        projectId: "project-1",
        backgroundVersion: "version with spaces",
        viewMode: "board",
      }),
    );

    expect(result.current).toBe(
      "https://api.example.test/api/project/project-1/background?v=version%20with%20spaces",
    );
    preferences.showProjectBackgrounds = false;
    rerender();
    expect(result.current).toBeNull();
  });

  it.each([
    { projectId: "project-1", backgroundVersion: null, viewMode: "board" },
    { projectId: "project-1", backgroundVersion: "v1", viewMode: "list" },
  ] as const)(
    "omits the $viewMode background for project $projectId at version $backgroundVersion",
    (props) => {
      const { result } = renderHook(() => useProjectBackground(props));

      expect(result.current).toBeNull();
    },
  );
});
