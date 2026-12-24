import { pathToFileURL } from "node:url";

const required = [
  "smoke",
  "smoke-dependencies",
  "peekareq-tests",
  "slop-labeler-tests",
  "quality",
  "typecheck",
  "unit",
  "unit-web",
  "build",
  "release-controls",
  "integration",
  "docker-build",
  "workflows",
  "storage",
  "split-images",
  "secret-scan",
];
const eventsWithoutSmoke = [
  "push",
  "workflow_dispatch",
  "workflow_call",
  "schedule",
];

export function assessGate({ eventName, jobs }) {
  if (!jobs || typeof jobs !== "object") return "failure";
  if (required.some((name) => !(name in jobs))) return "failure";
  const mayBeSkipped = new Set();
  if (eventsWithoutSmoke.includes(eventName)) mayBeSkipped.add("smoke");
  if (eventName === "schedule") mayBeSkipped.add("secret-scan");
  for (const [name, status] of Object.entries(jobs)) {
    if (status === "skipped" && mayBeSkipped.has(name)) continue;
    if (status !== "success") return "failure";
  }
  return "success";
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const result = assessGate({
    eventName: process.env.GITHUB_EVENT_NAME,
    jobs: JSON.parse(process.env.CI_GATE_JOBS),
  });
  console.log(`CI result gate: ${result}`);
  if (result !== "success") process.exitCode = 1;
}
