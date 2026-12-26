import { useCallback, useEffect, useRef, useState } from "react";
import type { NotificationPreferences } from "@/fetchers/notification-preferences/get-notification-preferences";
import type { UpdateNotificationPreferencesRequest } from "@/fetchers/notification-preferences/update-notification-preferences";
import { useUpdateNotificationPreferences } from "@/hooks/mutations/notification-preferences/use-notification-preferences";
import {
  type EventPreferences,
  type EventSwitchKey,
  toEventPreferences,
} from "./event-preferences";
import { getValidLeadTimeMinutes, type LeadTime } from "./lead-time";

export const LEAD_TIME_SAVE_DELAY_MS = 600;

type Toggle = { key: EventSwitchKey; checked: boolean };

export function useEventPreferencesAutosave(
  preferences: NotificationPreferences,
) {
  const [state, setState] = useState(() => ({
    ...toEventPreferences(preferences),
    leadTimeReset: 0,
  }));
  const { mutateAsync } = useUpdateNotificationPreferences({ silent: true });
  const saved = useRef({ ...state });
  const latest = useRef<Partial<Record<EventSwitchKey, Toggle>>>({});
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<{ value: LeadTime; minutes: number } | null>(null);
  const submitted = useRef<LeadTime | null>(null);

  const save = useCallback(
    async (toggle?: Toggle) => {
      const payload: UpdateNotificationPreferencesRequest = {};
      let leadTime: LeadTime | null = null;
      if (
        !toggle ||
        (toggle.key === "dueDateReminderEnabled" && !toggle.checked)
      ) {
        window.clearTimeout(timer.current);
        const edit = pending.current;
        pending.current = null;
        if (
          edit &&
          (submitted.current ||
            edit.minutes !== getValidLeadTimeMinutes(saved.current.leadTime))
        ) {
          leadTime = edit.value;
          submitted.current = leadTime;
          payload.dueDateReminderLeadTimeMinutes = edit.minutes;
        }
      }
      if (toggle) {
        latest.current[toggle.key] = toggle;
        payload[toggle.key] = toggle.checked;
      } else if (!leadTime) {
        return;
      }

      try {
        await mutateAsync(payload);
        if (toggle) saved.current[toggle.key] = toggle.checked;
        if (leadTime) saved.current.leadTime = leadTime;
      } catch {
        // A failed request must not roll back a newer edit to the same field.
        const rollback: Partial<EventPreferences> = {};
        if (toggle && latest.current[toggle.key] === toggle) {
          rollback[toggle.key] = saved.current[toggle.key];
        }
        const previous = saved.current.leadTime;
        setState((current) => ({
          ...current,
          ...rollback,
          ...(current.leadTime === leadTime && {
            leadTime: previous,
            leadTimeReset: current.leadTimeReset + 1,
          }),
        }));
      } finally {
        if (submitted.current === leadTime) submitted.current = null;
      }
    },
    [mutateAsync],
  );

  useEffect(
    () => () => {
      void save();
    },
    [save],
  );

  const setSwitch = (key: EventSwitchKey, checked: boolean) => {
    setState((current) => ({ ...current, [key]: checked }));
    void save({ key, checked });
  };

  const setLeadTime = (leadTime: LeadTime) => {
    setState((current) => ({ ...current, leadTime }));
    window.clearTimeout(timer.current);
    const minutes = getValidLeadTimeMinutes(leadTime);
    pending.current =
      state.dueDateReminderEnabled && minutes !== null
        ? { value: leadTime, minutes }
        : null;
    if (pending.current) {
      timer.current = window.setTimeout(save, LEAD_TIME_SAVE_DELAY_MS);
    }
  };

  return { state, setSwitch, setLeadTime };
}
