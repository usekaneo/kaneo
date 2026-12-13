const pending = new Set<Promise<unknown>>();

export function trackEventWork<T>(work: Promise<T>) {
  pending.add(work);
  const settled = () => pending.delete(work);
  void work.then(settled, settled);
  return work;
}

export async function drainEventWork() {
  // An event can start another event or a detached delivery before it settles.
  while (pending.size) await Promise.allSettled(pending);
}
