import { getLabelColor } from "../../../../../apps/api/src/plugins/sync/label-colors";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  addLabelsToIssue,
  removeLabel,
} from "../../../../../apps/api/src/plugins/github/utils/labels";

const write = <T>(send: () => Promise<T>) => send();

function createOctokitMock() {
  return {
    rest: {
      issues: {
        getLabel: vi.fn(),
        createLabel: vi.fn(),
        addLabels: vi.fn(),
        removeLabel: vi.fn(),
      },
    },
  };
}

describe("github labels helpers", () => {
  it("returns explicit and fallback colors", () => {
    expect(getLabelColor("priority:urgent")).toBe("EF4444");
    expect(getLabelColor("status:done")).toBe("10B981");
    expect(getLabelColor("custom:label")).toBe("6B7280");
    expect(getLabelColor("constructor")).toBe("6B7280");
  });

  it("creates missing labels only when needed", async () => {
    const octokit = createOctokitMock();
    octokit.rest.issues.getLabel
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce({ status: 404 });

    await addLabelsToIssue(
      octokit as never,
      "usekaneo",
      "kaneo",
      12,
      ["status:done", "priority:high"],
      write,
    );

    expect(octokit.rest.issues.getLabel).toHaveBeenCalledTimes(2);
    expect(octokit.rest.issues.createLabel).toHaveBeenCalledTimes(1);
    expect(octokit.rest.issues.createLabel).toHaveBeenCalledWith({
      owner: "usekaneo",
      repo: "kaneo",
      name: "priority:high",
      color: "F97316",
    });
  });

  it("adds labels after ensuring they exist", async () => {
    const octokit = createOctokitMock();
    octokit.rest.issues.getLabel.mockResolvedValue({});

    await addLabelsToIssue(
      octokit as never,
      "usekaneo",
      "kaneo",
      12,
      ["priority:low", "status:done"],
      write,
    );

    expect(octokit.rest.issues.getLabel).toHaveBeenCalledTimes(2);
    expect(octokit.rest.issues.createLabel).not.toHaveBeenCalled();
    expect(octokit.rest.issues.addLabels).toHaveBeenCalledWith({
      owner: "usekaneo",
      repo: "kaneo",
      issue_number: 12,
      labels: ["priority:low", "status:done"],
    });
  });

  it("ignores missing labels during removal", async () => {
    const octokit = createOctokitMock();
    octokit.rest.issues.removeLabel.mockRejectedValue({ status: 404 });

    await expect(
      removeLabel(
        octokit as never,
        "usekaneo",
        "kaneo",
        21,
        "status:done",
        write,
      ),
    ).resolves.toBeUndefined();
  });

  it("rethrows unexpected label removal errors", async () => {
    const octokit = createOctokitMock();
    const error = new Error("gone");
    octokit.rest.issues.removeLabel.mockRejectedValue(error);

    await expect(
      removeLabel(
        octokit as never,
        "usekaneo",
        "kaneo",
        21,
        "status:done",
        write,
      ),
    ).rejects.toThrow("gone");
  });
});

it("does not create or assign labels after a rate-limited lookup", async () => {
  const octokit = createOctokitMock();
  const error = {
    status: 429,
    response: { headers: { "retry-after": "120" } },
  };
  octokit.rest.issues.getLabel.mockRejectedValueOnce(error);
  await expect(
    addLabelsToIssue(
      octokit as never,
      "org",
      "repo",
      12,
      ["status:done"],
      write,
    ),
  ).rejects.toBe(error);
  expect(octokit.rest.issues.createLabel).not.toHaveBeenCalled();
  expect(octokit.rest.issues.addLabels).not.toHaveBeenCalled();
});
