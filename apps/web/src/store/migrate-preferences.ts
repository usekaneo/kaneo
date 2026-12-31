import { isRecord } from "@/lib/value-guards";
import type { PluginLayoutId } from "@/lib/plugins/plugin-layout-id";

export const PREFERENCES_VERSION = 1;

const GANTT_LAYOUT: PluginLayoutId = "plugin:gantt:timeline";

export function migratePreferences(persisted: unknown, version: number) {
  if (version >= PREFERENCES_VERSION || !isRecord(persisted)) return persisted;
  return persisted.taskLayout === "gantt"
    ? { ...persisted, taskLayout: GANTT_LAYOUT }
    : persisted;
}
