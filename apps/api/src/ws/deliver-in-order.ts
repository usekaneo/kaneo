// Scope the queue to this live group of project sockets. A new group after
// a move or disconnect never waits on the old project's access checks.
const tails = new WeakMap<object, Promise<void>>();

export function deliverInOrder<T>(
  group: object,
  ready: Promise<T>,
  send: (value: T) => void,
) {
  // Start access checks and apply revocations immediately. Only sending waits.
  // A failed check must still wait its turn, or its successor could skip ahead.
  const delivery = Promise.allSettled([tails.get(group), ready]).then(
    ([, result]) => {
      if (result.status === "rejected") throw result.reason;
      send(result.value);
    },
  );
  tails.set(group, delivery);
  const clear = () => {
    if (tails.get(group) === delivery) tails.delete(group);
  };
  void delivery.then(clear, clear);
  return delivery;
}
