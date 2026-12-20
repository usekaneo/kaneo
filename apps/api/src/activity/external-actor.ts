import { isHttpUrl } from "../utils/is-http-url";

export type ExternalActor = {
  name: string;
  avatar: string | null;
  source: "github" | "gitea" | "gitlab";
};

const isStorableText = (value: unknown): value is string =>
  typeof value === "string" &&
  value.trim() !== "" &&
  !/[\p{Cc}\p{Bidi_Control}]/u.test(value);

export function externalActor(
  name: unknown,
  avatar: unknown,
  source: ExternalActor["source"],
): ExternalActor | undefined {
  if (!isStorableText(name)) return undefined;
  return {
    name: name.trim(),
    avatar: isStorableText(avatar) && isHttpUrl(avatar) ? avatar : null,
    source,
  };
}

const sources = { github: "GitHub", gitea: "Gitea", gitlab: "GitLab" };

// Older clients only display externalUserName. Keep the provider visible
// even there, without changing usernames on synced comments.
export function externalActivityName(row: {
  type: string;
  externalSource: string | null;
  externalUserName: string | null;
}) {
  const { externalSource: source, externalUserName: name } = row;
  if (row.type !== "status_changed" || !name || !source) return name;
  return Object.hasOwn(sources, source)
    ? `${sources[source as ExternalActor["source"]]} · ${name}`
    : name;
}
