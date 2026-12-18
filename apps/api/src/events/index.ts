import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { drainEventWork, trackEventWork } from "./pending";

const EVENTS = new EventEmitter();
EVENTS.setMaxListeners(100);
export const eventContext = new AsyncLocalStorage<{ initiatorId: string }>();

export type EventPayload<T = unknown> = {
  id: string;
  type: string;
  data: T;
  timestamp: string;
};

type EventOptions = { waitForHandlers?: boolean; requireDelivery?: boolean };

export async function shutdownEventBus(): Promise<void> {
  await drainEventWork();
  EVENTS.removeAllListeners();
}

export async function publishEvent(
  eventType: string,
  data: unknown,
  options?: EventOptions,
): Promise<void> {
  let enhancedData = null;
  if (typeof data === "object" && data !== null) {
    const store = eventContext.getStore();
    enhancedData = { ...data, initiatorId: store?.initiatorId };
  }

  const payload: EventPayload = {
    id: randomUUID(),
    type: eventType,
    data: enhancedData || data,
    timestamp: new Date().toISOString(),
  };

  try {
    if (options?.waitForHandlers || options?.requireDelivery) {
      // EventEmitter.emit discards promises. Bounded producers must await the
      // actual subscriber wrappers before starting their next item.
      for (const listener of EVENTS.listeners(eventType))
        await listener(payload, options);
    } else {
      EVENTS.emit(eventType, payload);
    }
  } catch (error) {
    console.error("Failed to publish event:", error);
    throw error;
  }
}

export async function subscribeToEvent<T>(
  eventType: string,
  handler: (
    data: T,
    event: EventPayload<T>,
    options?: EventOptions,
  ) => Promise<void>,
): Promise<void> {
  try {
    const handle = async (payload: EventPayload<T>, options?: EventOptions) => {
      try {
        await handler(payload.data, payload, options);
      } catch (error) {
        if (options?.requireDelivery) throw error;
        console.error(`Error processing event ${eventType}:`, error);
      }
    };
    EVENTS.on(eventType, (payload, options) =>
      trackEventWork(handle(payload, options)),
    );
  } catch (error) {
    console.error("Failed to subscribe to event:", error);
    throw error;
  }
}
