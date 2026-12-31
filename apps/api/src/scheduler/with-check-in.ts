import * as Sentry from "@sentry/node";
import { trackEventWork } from "../events/pending";

type JobOutcome = { degraded?: boolean };

// Cron jobs swallow their operational failures (per-item try/catch) so they
// can keep processing the rest of the batch. Reporting Sentry status purely
// from the thrown-rejection channel would always show "ok" for any partially
// failed run. Inspect the returned outcome instead so handled failures light
// up the monitor without aborting the rest of the work. Unexpected throws are
// captured as exception events and swallowed so one bad tick can't take down
// the scheduler via an unhandled rejection.
export function withCheckIn<T>(
  name: string,
  fn: () => Promise<T>,
  reportIntervalMs = 0,
) {
  let nextReport = 0;
  let pendingFailure = false;
  return async (): Promise<void> => {
    // Fast workers still run every tick. Carry any failures forward to the
    // next heartbeat instead of sending thousands of idle check-ins per hour.
    const report = !reportIntervalMs || Date.now() >= nextReport;
    if (report) nextReport = Date.now() + reportIntervalMs;
    const checkInId = report
      ? Sentry.captureCheckIn({
          monitorSlug: name,
          status: "in_progress",
        })
      : undefined;
    try {
      const result = await trackEventWork(fn());
      const degraded =
        pendingFailure ||
        Boolean((result as JobOutcome | null | undefined)?.degraded);
      pendingFailure = !report && degraded;
      if (!report) return;
      Sentry.captureCheckIn({
        checkInId,
        monitorSlug: name,
        status: degraded ? "error" : "ok",
      });
    } catch (error) {
      Sentry.captureException(error, { tags: { area: "cron", job: name } });
      pendingFailure = !report;
      if (report)
        Sentry.captureCheckIn({
          checkInId,
          monitorSlug: name,
          status: "error",
        });
      console.error(`Cron job ${name} failed`, error);
    }
  };
}
