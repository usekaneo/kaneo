import type Redis from "ioredis";
import * as v from "valibot";
import { closeRedis, getRedisPub, getRedisSub } from "../redis";
import type {
  BroadcastAdapter,
  BroadcastMessage,
  UserBroadcast,
} from "./broadcast-adapter";

const CHANNEL_PREFIX = "kaneo:ws:";
const CHANNEL_SUFFIX = ":broadcast";
const CHANNEL_PATTERN = `${CHANNEL_PREFIX}*${CHANNEL_SUFFIX}`;

const USER_CHANNEL_PREFIX = "kaneo:ws-user:";
const USER_CHANNEL_PATTERN = `${USER_CHANNEL_PREFIX}*${CHANNEL_SUFFIX}`;

const broadcastMessageSchema = v.object({
  projectId: v.string(),
  message: v.object({
    type: v.string(),
    projectId: v.string(),
    taskId: v.optional(v.string()),
    tasks: v.optional(
      v.array(
        v.object({
          id: v.string(),
          position: v.number(),
          status: v.optional(v.string()),
        }),
      ),
    ),
    sourceTaskId: v.optional(v.string()),
    targetTaskId: v.optional(v.string()),
    linksChanged: v.optional(v.boolean()),
    taskTitleChanged: v.optional(v.boolean()),
  }),
  excludeInitiatorId: v.optional(v.string()),
  authorizationBatch: v.optional(v.string()),
});

const userBroadcastSchema = v.object({
  userId: v.string(),
  message: v.looseObject({ type: v.string() }),
  origin: v.optional(v.string()),
});

export class RedisBroadcastAdapter implements BroadcastAdapter {
  private readonly deliveries = new Set<Promise<void>>();
  private recoveryHandler: (() => void) | null = null;
  private subscribed = false;
  private userSubscribed = false;
  private _pmessageHandler:
    | ((pattern: string, channel: string, data: string) => void)
    | null = null;
  private _userPmessageHandler:
    | ((pattern: string, channel: string, data: string) => void)
    | null = null;

  private trackDelivery(delivery: Promise<void>) {
    this.deliveries.add(delivery);
    const settled = () => this.deliveries.delete(delivery);
    void delivery.then(settled, settled);
  }

  async publish(msg: BroadcastMessage): Promise<void> {
    await getRedisPub().publish(
      this.channelForProject(msg.projectId),
      JSON.stringify(msg),
    );
  }

  async publishToUser(msg: UserBroadcast): Promise<void> {
    await getRedisPub().publish(
      this.channelForUser(msg.userId),
      JSON.stringify(msg),
    );
  }

  async subscribe(
    handler: (msg: BroadcastMessage) => void | Promise<void>,
  ): Promise<void> {
    if (this.subscribed) return;
    this.subscribed = true;

    // Pattern-subscribe to ALL project channels at once
    // "pmessage" fires for pattern subscriptions (not "message")
    this._pmessageHandler = (
      pattern: string,
      _channel: string,
      data: string,
    ) => {
      if (pattern !== CHANNEL_PATTERN) return;
      try {
        const parsed = v.safeParse(broadcastMessageSchema, JSON.parse(data));
        if (!parsed.success) {
          console.error("Invalid broadcast message:", parsed.issues);
          return;
        }
        this.trackDelivery(
          Promise.resolve(handler(parsed.output)).catch((error) => {
            console.error("Failed to deliver project broadcast:", error);
          }),
        );
      } catch (err) {
        console.error("Failed to parse broadcast message:", err);
      }
    };
    (getRedisSub() as Redis).on("pmessage", this._pmessageHandler);
    await getRedisSub().psubscribe(CHANNEL_PATTERN);
  }

  async subscribeToUser(
    handler: (msg: UserBroadcast) => void | Promise<void>,
    onRecovery?: () => Promise<void>,
  ): Promise<void> {
    if (this.userSubscribed) return;
    this.userSubscribed = true;

    this._userPmessageHandler = (
      pattern: string,
      channel: string,
      data: string,
    ) => {
      if (pattern !== USER_CHANNEL_PATTERN) return;
      try {
        const parsed = v.safeParse(userBroadcastSchema, JSON.parse(data));
        if (!parsed.success) {
          console.error("Invalid user broadcast message:", parsed.issues);
          return;
        }
        if (channel !== this.channelForUser(parsed.output.userId)) {
          console.error("User broadcast channel and payload disagree");
          return;
        }
        this.trackDelivery(
          Promise.resolve(handler(parsed.output as UserBroadcast)).catch(
            (error) => {
              console.error("Failed to deliver user broadcast:", error);
            },
          ),
        );
      } catch (err) {
        console.error("Failed to parse user broadcast message:", err);
      }
    };
    (getRedisSub() as Redis).on("pmessage", this._userPmessageHandler);
    if (onRecovery) {
      this.recoveryHandler = () => {
        if (!this.userSubscribed) return;
        // A browser socket can stay open while this subscriber misses messages.
        // Restore the subscription before taking an authoritative snapshot.
        this.trackDelivery(
          getRedisSub()
            .psubscribe(USER_CHANNEL_PATTERN)
            .then(async () => {
              if (this.userSubscribed) await onRecovery();
            })
            .catch((error) => {
              console.error(
                "Failed to recover user broadcast subscription:",
                error,
              );
            }),
        );
      };
      getRedisSub().on("ready", this.recoveryHandler);
    }
    await getRedisSub().psubscribe(USER_CHANNEL_PATTERN);
  }

  async shutdown(): Promise<void> {
    const sub = getRedisSub() as Redis;
    this.userSubscribed = false;
    if (this.recoveryHandler) {
      sub.off("ready", this.recoveryHandler);
      this.recoveryHandler = null;
    }

    try {
      // The publisher and subscriber use different connections. A final
      // published message can arrive before the unsubscribe acknowledgement.
      await Promise.all([
        sub.punsubscribe(CHANNEL_PATTERN),
        sub.punsubscribe(USER_CHANNEL_PATTERN),
      ]);
    } finally {
      if (this._pmessageHandler) {
        sub.off("pmessage", this._pmessageHandler);
        this._pmessageHandler = null;
      }
      if (this._userPmessageHandler) {
        sub.off("pmessage", this._userPmessageHandler);
        this._userPmessageHandler = null;
      }
      this.subscribed = false;
      await Promise.allSettled(this.deliveries);
      await closeRedis();
    }
  }

  private channelForProject(projectId: string): string {
    return `${CHANNEL_PREFIX}${projectId}${CHANNEL_SUFFIX}`;
  }

  private channelForUser(userId: string): string {
    return `${USER_CHANNEL_PREFIX}${userId}${CHANNEL_SUFFIX}`;
  }
}
