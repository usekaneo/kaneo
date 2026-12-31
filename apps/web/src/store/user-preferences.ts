import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { PluginLayoutId } from "@/lib/plugins/plugin-layout-id";
import { migratePreferences, PREFERENCES_VERSION } from "./migrate-preferences";

export const WEEK_START_DAYS = [0, 1, 6] as const;
export type WeekStartDay = (typeof WEEK_START_DAYS)[number];

export function isWeekStartDay(value: number): value is WeekStartDay {
  return WEEK_START_DAYS.some((day) => day === value);
}

export type TaskLayout = "board" | "list" | "calendar" | PluginLayoutId;

type PriorityIconStyle = "marks" | "classic";

type UserPreferencesStore = {
  theme: "light" | "dark" | "system";
  setTheme: (theme: "light" | "dark" | "system") => void;

  viewMode: "board" | "list";
  setViewMode: (mode: "board" | "list") => void;

  taskLayout: TaskLayout;
  setTaskLayout: (layout: TaskLayout) => void;

  advancedSettings: boolean;
  setAdvancedSettings: (enabled: boolean) => void;

  showTaskNumbers: boolean;
  setShowTaskNumbers: (show: boolean) => void;
  showAssignees: boolean;
  setShowAssignees: (show: boolean) => void;
  showDueDates: boolean;
  setShowDueDates: (show: boolean) => void;
  showLabels: boolean;
  setShowLabels: (show: boolean) => void;
  showPriority: boolean;
  setShowPriority: (show: boolean) => void;
  showProjectBackgrounds: boolean;
  setShowProjectBackgrounds: (show: boolean) => void;
  showTaskItemCounts: boolean;
  setShowTaskItemCounts: (show: boolean) => void;
  hiddenCardFieldIds: string[];
  toggleCardFieldHidden: (fieldId: string) => void;
  resetDisplayPreferences: () => void;

  sidebarDefaultOpen: boolean;
  setSidebarDefaultOpen: (open: boolean) => void;

  weekStartsOn: WeekStartDay;
  setWeekStartsOn: (weekStartsOn: WeekStartDay) => void;
  calendarWrapTaskTitles: boolean;
  setCalendarWrapTaskTitles: (enabled: boolean) => void;
  calendarShowAllTasks: boolean;
  setCalendarShowAllTasks: (enabled: boolean) => void;

  priorityIconStyle: PriorityIconStyle;
  setPriorityIconStyle: (style: PriorityIconStyle) => void;
};

export const useUserPreferencesStore = create<UserPreferencesStore>()(
  persist(
    (set) => ({
      theme: "dark",
      setTheme: (theme) => {
        if ("startViewTransition" in document) {
          document.startViewTransition(() => {
            set({ theme });
          });
        } else {
          set({ theme });
        }
      },

      viewMode: "board",
      setViewMode: (mode) => set({ viewMode: mode }),

      taskLayout: "board",
      setTaskLayout: (layout) => set({ taskLayout: layout }),

      advancedSettings: false,
      setAdvancedSettings: (enabled) => set({ advancedSettings: enabled }),

      showTaskNumbers: true,
      setShowTaskNumbers: (show) => set({ showTaskNumbers: show }),
      showAssignees: true,
      setShowAssignees: (show) => set({ showAssignees: show }),
      showDueDates: true,
      setShowDueDates: (show) => set({ showDueDates: show }),
      showLabels: true,
      setShowLabels: (show) => set({ showLabels: show }),
      showPriority: true,
      setShowPriority: (show) => set({ showPriority: show }),
      showProjectBackgrounds: true,
      setShowProjectBackgrounds: (show) =>
        set({ showProjectBackgrounds: show }),
      showTaskItemCounts: true,
      setShowTaskItemCounts: (show) => set({ showTaskItemCounts: show }),
      hiddenCardFieldIds: [],
      toggleCardFieldHidden: (fieldId) =>
        set((state) => ({
          hiddenCardFieldIds: state.hiddenCardFieldIds.includes(fieldId)
            ? state.hiddenCardFieldIds.filter((id) => id !== fieldId)
            : [...state.hiddenCardFieldIds, fieldId],
        })),
      resetDisplayPreferences: () =>
        set({
          hiddenCardFieldIds: [],
          showAssignees: true,
          showDueDates: true,
          showLabels: true,
          showTaskNumbers: true,
          showPriority: true,
          showTaskItemCounts: true,
        }),

      sidebarDefaultOpen: true,
      setSidebarDefaultOpen: (open) => set({ sidebarDefaultOpen: open }),

      weekStartsOn: 0,
      setWeekStartsOn: (weekStartsOn) => set({ weekStartsOn }),
      calendarWrapTaskTitles: false,
      setCalendarWrapTaskTitles: (enabled) =>
        set({ calendarWrapTaskTitles: enabled }),
      calendarShowAllTasks: false,
      setCalendarShowAllTasks: (enabled) =>
        set({ calendarShowAllTasks: enabled }),

      priorityIconStyle: "marks",
      setPriorityIconStyle: (priorityIconStyle) => set({ priorityIconStyle }),
    }),
    {
      name: "user-preferences",
      storage: createJSONStorage(() => localStorage),
      version: PREFERENCES_VERSION,
      migrate: (persisted, version) =>
        migratePreferences(persisted, version) as UserPreferencesStore,
      onRehydrateStorage: () => (state) => {
        if (state && !isWeekStartDay(state.weekStartsOn)) {
          state.setWeekStartsOn(0);
        }
      },
    },
  ),
);
