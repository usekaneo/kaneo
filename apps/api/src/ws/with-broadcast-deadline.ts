export function withBroadcastDeadline<T>(
  lookup: Promise<T>,
  onTimeout?: () => void,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      onTimeout?.();
      resolve(null);
    }, 5_000);
    timer.unref?.();
  });
  return Promise.race([lookup, deadline]).finally(() => clearTimeout(timer));
}
