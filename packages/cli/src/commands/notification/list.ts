import { Effect, Option } from "effect";
import { Command, Flag } from "effect/cli";
import {
  listNotifications,
  NOTIFICATION_PAGE_CAP,
} from "../../api/notifications.js";
import { emit } from "../../output/emit.js";
import { withSpinner } from "../../output/spinner.js";
import { Session } from "../../services/session.js";
import { lookupNotificationTasks } from "../../notifications/lookup-notification-tasks.js";
import { normalizeNotification } from "../../notifications/normalize-notification.js";
import { toNotificationJson } from "../../notifications/notification-json.js";
import { renderNotificationList } from "../../notifications/render-notification-list.js";
import { ApiLayer } from "../api-layer.js";
import { checkLimit } from "../check-limit.js";

const runNotificationList = Effect.fn("command.notification.list")(
  function* (options: { readonly unread: boolean; readonly limit: number }) {
    yield* checkLimit(options.limit);
    const session = yield* Session;
    const workspaceId = Option.getOrUndefined(session.workspace)?.id;
    const { count, unreadCount, shown, lookup } = yield* withSpinner(
      "Loading notifications",
    )(
      Effect.gen(function* () {
        const raw = yield* listNotifications(workspaceId);
        const unread = raw.filter((item) => item.isRead !== true);
        const matching = options.unread ? unread : raw;
        const shown = matching
          .slice(0, options.limit)
          .map(normalizeNotification);
        const lookup = yield* lookupNotificationTasks(shown);
        return { count: raw.length, unreadCount: unread.length, shown, lookup };
      }),
    );
    const notifications = shown.map((view) =>
      toNotificationJson(view, lookup, session.webUrl),
    );
    yield* emit(notifications, (ui) =>
      renderNotificationList(ui, {
        notifications,
        unreadOnly: options.unread,
        unreadCount,
        hidden: (options.unread ? unreadCount : count) - notifications.length,
        capped: count >= NOTIFICATION_PAGE_CAP,
        now: new Date(),
      }),
    );
  },
);

export const notificationList = Command.make(
  "list",
  {
    unread: Flag.Boolean("unread").pipe(
      Flag.withAlias("u"),
      Flag.withDescription("Only unread notifications"),
      Flag.withDefault(false),
    ),
    limit: Flag.Int("limit").pipe(
      Flag.withAlias("L"),
      Flag.withDescription(
        `Maximum number to show (the server keeps the latest ${NOTIFICATION_PAGE_CAP})`,
      ),
      Flag.withDefault(20),
    ),
  },
  runNotificationList,
).pipe(
  Command.withDescription(
    "List your latest notifications, in the selected workspace if there is one",
  ),
  Command.provide(ApiLayer),
);
