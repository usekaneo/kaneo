import { useEffect, useState } from "react";
import type { ProjectWithTasks } from "@/types/project";
import { type BoardFilters, filterTasks } from "./filter-tasks";

const DEFAULT_FILTERS: BoardFilters = {
  status: null,
  priority: null,
  assignee: null,
  dueDate: null,
  labels: null,
};

const FILTER_KEYS = Object.keys(DEFAULT_FILTERS) as (keyof BoardFilters)[];

function normalizeFilters(raw: unknown): BoardFilters {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_FILTERS;
  }

  const candidate = raw as Partial<Record<keyof BoardFilters, unknown>>;
  const normalized = { ...DEFAULT_FILTERS };

  for (const key of FILTER_KEYS) {
    const value = candidate[key];
    if (Array.isArray(value)) {
      const values = value.filter((v): v is string => typeof v === "string");
      normalized[key] = values.length > 0 ? values : null;
    }
  }

  return normalized;
}

export function useTaskFilters(project: ProjectWithTasks) {
  const storageKey = `kaneo:board-filters:${project.id}`;
  const [saved, setSaved] = useState<{
    key: string;
    filters: BoardFilters;
  } | null>(null);
  const filters = saved?.key === storageKey ? saved.filters : DEFAULT_FILTERS;

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(storageKey);
      const filters = stored
        ? normalizeFilters(JSON.parse(stored))
        : DEFAULT_FILTERS;
      setSaved({ key: storageKey, filters });
    } catch {
      setSaved({ key: storageKey, filters: DEFAULT_FILTERS });
    }
  }, [storageKey]);

  function saveFilters(next: BoardFilters) {
    setSaved({ key: storageKey, filters: next });
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // The preview still works when the browser blocks storage.
    }
  }

  const hasActiveFilters = Object.values(filters).some(
    (filter) => filter !== null,
  );
  const filteredProject = hasActiveFilters
    ? {
        ...project,
        columns: project.columns.map((column) => ({
          ...column,
          tasks: filterTasks(column.tasks, filters),
        })),
      }
    : project;

  return {
    filters,
    filteredProject,
    hasActiveFilters,
    clearFilters: () => saveFilters(DEFAULT_FILTERS),
    updateFilter: (key: keyof BoardFilters, value: string[] | null) =>
      saveFilters({ ...filters, [key]: value }),
  };
}
