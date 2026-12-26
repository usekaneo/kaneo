type BranchConfig = {
  branchPattern?: string;
  customBranchRegex?: string;
};

function escapePattern(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function createBranchRegex(
  pattern: string,
  projectSlug: string,
): RegExp {
  const regexPattern = escapePattern(pattern)
    .replace("\\{number\\}", "(\\d+)")
    // The web client drops non-ASCII characters, so a title can be empty.
    .replace("\\{title\\}", "[a-z0-9-]*")
    .replace("\\{slug\\}", () => escapePattern(projectSlug.toLowerCase()));

  // Allow optional suffix after the pattern (e.g., lif-3-part-1)
  return new RegExp(`^${regexPattern}(?:-.*)?$`, "i");
}

export function extractTaskNumberFromBranch(
  branchName: string,
  config: BranchConfig,
  projectSlug: string,
): number | null {
  let regex: RegExp;
  if (config.customBranchRegex) {
    try {
      regex = new RegExp(config.customBranchRegex, "i");
    } catch {
      console.error("Invalid custom branch regex");
      return null;
    }
  } else {
    regex = createBranchRegex(
      config.branchPattern || "{slug}-{number}",
      projectSlug,
    );
  }
  const match = branchName.match(regex);
  if (!match?.[1]) return null;
  const number = Number.parseInt(match[1], 10);
  return Number.isNaN(number) ? null : number;
}

const URL_PATTERN = /\bhttps?:\/\/\S+/gi;

function withShortLinksAsTickets(text: string) {
  return text.replace(URL_PATTERN, (url) => {
    const ticket = url.match(
      /\/task\/([^/?#\s]+-\d+)(?![\p{L}\p{N}\p{M}_~-])/u,
    )?.[1];
    return ticket ? ` ${ticket} ` : url;
  });
}

export function extractExplicitTaskNumber(
  text: string,
  projectSlug?: string,
): number | null {
  if (projectSlug) {
    const slug = escapePattern(projectSlug);
    const key = withShortLinksAsTickets(text).match(
      new RegExp(`(?:^|[^\\w-])${slug}-(\\d+)(?=$|[^\\w])`, "i"),
    );
    if (key?.[1]) return Number.parseInt(key[1], 10);
  }

  const task = text
    .replace(URL_PATTERN, "<link>")
    .match(/\btask[:\-\s#]+(\d+)\b/i);
  return task?.[1] ? Number.parseInt(task[1], 10) : null;
}

export function extractTaskNumber(
  branchName: string,
  prTitle: string | undefined,
  prBody: string | undefined,
  config: BranchConfig,
  projectSlug: string,
): number | null {
  return (
    extractTaskNumberFromBranch(branchName, config, projectSlug) ??
    extractExplicitTaskNumber(prTitle ?? "", projectSlug) ??
    extractExplicitTaskNumber(prBody ?? "", projectSlug)
  );
}
