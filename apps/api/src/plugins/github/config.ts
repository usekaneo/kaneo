import { configValidator } from "../config-validator";
import * as v from "valibot";
import { type SyncRules, syncRulesSchema } from "../sync/rules";

export const branchPatterns = [
  "{slug}-{number}",
  "{slug}-{number}-{title}",
  "{number}",
  "{number}-{title}",
  "feature/{slug}-{number}",
  "feature/{number}-{title}",
  "fix/{slug}-{number}",
  "fix/{number}-{title}",
] as const;

export const githubConfigSchema = v.object({
  repositoryOwner: v.string(),
  repositoryName: v.string(),
  installationId: v.nullable(v.number()),
  repositoryId: v.optional(v.number()),
  verifiedGithubAccountId: v.optional(v.string()),
  verifiedByUserId: v.optional(v.string()),
  syncRules: v.optional(
    v.custom<SyncRules>((value) => syncRulesSchema.safeParse(value).success),
  ),
  branchPattern: v.optional(v.string()),
  customBranchRegex: v.optional(v.string()),
  commentTaskLinkOnGitHubIssue: v.optional(v.boolean()),
  createIssues: v.optional(v.boolean()),
  statusTransitions: v.optional(
    v.object({
      onBranchPush: v.optional(v.string()),
      onPROpen: v.optional(v.string()),
      onPRMerge: v.optional(v.string()),
    }),
  ),
});

export type GitHubConfig = v.InferOutput<typeof githubConfigSchema>;

export const validateGitHubConfig = configValidator(githubConfigSchema);

export const defaultGitHubConfig: Partial<GitHubConfig> = {
  branchPattern: "{slug}-{number}",
  commentTaskLinkOnGitHubIssue: true,
  statusTransitions: {
    onBranchPush: "in-progress",
    onPROpen: "in-review",
    onPRMerge: "done",
  },
};

/** Legacy integrations require explicit re-verification by a repository administrator. */
export function hasVerifiedGitHubBinding(config: GitHubConfig): boolean {
  return (
    Number.isSafeInteger(config.installationId) &&
    (config.installationId ?? 0) > 0 &&
    Number.isSafeInteger(config.repositoryId) &&
    (config.repositoryId ?? 0) > 0 &&
    typeof config.verifiedGithubAccountId === "string" &&
    /^[1-9][0-9]*$/.test(config.verifiedGithubAccountId) &&
    typeof config.verifiedByUserId === "string" &&
    config.verifiedByUserId.length > 0
  );
}
