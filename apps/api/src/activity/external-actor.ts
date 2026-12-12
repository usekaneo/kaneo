export type ExternalActor = {
  name: string;
  avatar: string | null;
  source: "github" | "gitea" | "gitlab";
};

const isStorableText = (value: unknown): value is string =>
  typeof value === "string" && value !== "" && !value.includes("\0");

export function externalActor(
  name: unknown,
  avatar: unknown,
  source: ExternalActor["source"],
): ExternalActor | undefined {
  if (!isStorableText(name)) return undefined;
  return { name, avatar: isStorableText(avatar) ? avatar : null, source };
}
