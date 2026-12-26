import { statusContext } from "./policy.mjs";

export function checkPublisher(github) {
  const ids = new Map();
  const rules = `https://github.com/${github.repository}/blob/main/CONTRIBUTING.md#contribution-eligibility`;
  return async (sha, result) => {
    const pending = result.state === "pending";
    const body = {
      name: statusContext,
      status: pending ? "in_progress" : "completed",
      ...(pending
        ? {}
        : { conclusion: result.state === "success" ? "success" : "failure" }),
      details_url: rules,
      output: {
        title: result.description,
        summary: `${result.description}\n\n[Contribution rules](${rules}).`,
      },
    };
    const id = ids.get(sha);
    const check = await github.request(
      `repos/${github.repository}/check-runs${id ? `/${id}` : ""}`,
      {
        method: id ? "PATCH" : "POST",
        body: id ? body : { ...body, head_sha: sha },
      },
    );
    if (!Number.isSafeInteger(check.id) || check.id <= 0) {
      throw new Error("GitHub did not return a check run ID.");
    }
    ids.set(sha, check.id);
  };
}
