import AsyncStorage from "@react-native-async-storage/async-storage";
import * as BackgroundTask from "expo-background-task";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { AppState, Platform } from "react-native";

import { api } from "./api/endpoints";
import { describeNotification } from "./describe";
import { parseInstant } from "./format";
import { i18n, loadDeviceLocale } from "./i18n";
import { sessionStore } from "./session";

/**
 * Kaneo has no mobile push service, so unread notifications are polled in the background
 * (the OS runs this at most every 15 minutes) and surfaced as local notifications.
 */
const BACKGROUND_TASK = "kaneo-notifications";
const SINCE_KEY = "kaneo.notifications.since";
const CHANNEL_ID = "kaneo_activity";
const MAX_POSTED = 5;

async function checkNotifications(): Promise<void> {
  if (!sessionStore.get().ready) await sessionStore.hydrate();
  const session = sessionStore.get().session;
  if (!session) return;
  // Runs headless, without the root layout that normally loads the locale.
  await loadDeviceLocale();
  const since = Number((await AsyncStorage.getItem(SINCE_KEY)) ?? 0);
  const notifications = await api.notifications();
  // Signing out or switching accounts mid-check must not surface the old account's alerts.
  const sameAccount = () => sessionStore.get().session?.token === session.token;
  if (!sameAccount()) return;
  const post = async (content: Notifications.NotificationContentInput) => {
    if (!sameAccount()) return;
    await Notifications.scheduleNotificationAsync({
      content,
      trigger: Platform.OS === "android" ? { channelId: CHANNEL_ID } : null,
    });
  };
  let newest = 0;
  const unread = [];
  for (const n of notifications) {
    const time = parseInstant(n.createdAt)?.getTime() ?? 0;
    newest = Math.max(newest, time);
    if (n.isRead !== true && time > since) unread.push(n);
  }
  // On the first run only remember where we are, so the existing backlog isn't replayed.
  if (since !== 0 && AppState.currentState !== "active") {
    unread.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    // Past the cap, the oldest are folded into one summary instead of being dropped silently.
    const hidden = Math.max(0, unread.length - (MAX_POSTED - 1));
    const shown = hidden > 1 ? unread.slice(-(MAX_POSTED - 1)) : unread;
    if (hidden > 1)
      await post({
        title: "Kaneo",
        body: i18n.t("mobile:background.summary", { count: hidden }),
        data: {},
      });
    for (const n of shown) {
      const text = describeNotification(n);
      await post({
        title: text.title,
        body: text.body ?? undefined,
        data:
          n.resourceType === "task" && n.resourceId
            ? { taskId: n.resourceId }
            : {},
      });
    }
  }
  if (!sameAccount()) return;
  await AsyncStorage.setItem(
    SINCE_KEY,
    String(Math.max(since, newest || Date.now())),
  );
}

TaskManager.defineTask(BACKGROUND_TASK, async () => {
  try {
    await checkNotifications();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: i18n.t("mobile:background.channelName"),
      description: i18n.t("mobile:background.channelDescription"),
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const next = await Notifications.requestPermissionsAsync();
  return next.granted;
}

export async function setBackgroundChecks(
  enabled: boolean,
  stillWanted: () => boolean = () => true,
) {
  const allowed = enabled && (await requestNotificationPermission());
  const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_TASK);
  if (!stillWanted()) return;
  if (allowed && !registered) {
    // Start from now, so the first background run already reports what arrived since.
    if (!(await AsyncStorage.getItem(SINCE_KEY)))
      await AsyncStorage.setItem(SINCE_KEY, String(Date.now()));
    if (!stillWanted()) return;
    await BackgroundTask.registerTaskAsync(BACKGROUND_TASK, {
      minimumInterval: 15,
    });
  } else if (!allowed && registered) {
    await BackgroundTask.unregisterTaskAsync(BACKGROUND_TASK);
    await AsyncStorage.removeItem(SINCE_KEY);
  }
}
