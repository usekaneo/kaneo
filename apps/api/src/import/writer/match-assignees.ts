import type { ImportedPerson } from "@kaneo/importers";

export type AssignableMember = { id: string; name: string; email: string };

export type AssigneeMatcher = {
  /** The user IDs of the people on one task who can be assigned. */
  match(people: readonly ImportedPerson[]): string[];
  warning(): string | null;
};

const LISTED_NAMES = 5;

function normalize(value: string | null | undefined) {
  return value?.normalize("NFKC").trim().toLowerCase() ?? "";
}

function displayName(person: ImportedPerson) {
  return person.name?.trim() || person.email?.trim() || "someone";
}

function listNames(names: string[]) {
  const listed = names.slice(0, LISTED_NAMES).join(", ");
  const rest = names.length - LISTED_NAMES;
  return rest > 0 ? `${listed}, and ${rest} more` : listed;
}

export function unmatchedAssigneeWarning(
  taskCount: number,
  names: string[],
): string | null {
  if (taskCount === 0) return null;
  const tasks = taskCount === 1 ? "1 task was" : `${taskCount} tasks were`;
  const people =
    names.length === 1
      ? "someone who is not a member"
      : "people who are not members";
  const assign = taskCount === 1 ? "the task" : "the tasks";
  return `${tasks} assigned to ${people} of this workspace (${listNames(names)}). Invite them, then assign ${assign}.`;
}

export function createAssigneeMatcher(
  members: readonly AssignableMember[],
): AssigneeMatcher {
  const byEmail = new Map<string, string>();
  const byName = new Map<string, string | null>();
  for (const member of members) {
    const email = normalize(member.email);
    if (email) byEmail.set(email, member.id);
    const name = normalize(member.name);
    if (name) byName.set(name, byName.has(name) ? null : member.id);
  }

  let unmatchedTasks = 0;
  const unmatchedNames = new Map<string, string>();

  function find(person: ImportedPerson) {
    const email = normalize(person.email);
    if (email) return byEmail.get(email) ?? null;
    const name = normalize(person.name);
    return name ? (byName.get(name) ?? null) : null;
  }

  return {
    match(people) {
      const userIds = new Set<string>();
      let unmatched = false;
      for (const person of people) {
        if (!normalize(person.email) && !normalize(person.name)) continue;
        const userId = find(person);
        if (userId) {
          userIds.add(userId);
          continue;
        }
        unmatched = true;
        const name = displayName(person);
        unmatchedNames.set(name.toLowerCase(), name);
      }
      if (unmatched) unmatchedTasks++;
      return [...userIds];
    },
    warning: () =>
      unmatchedAssigneeWarning(unmatchedTasks, [...unmatchedNames.values()]),
  };
}
