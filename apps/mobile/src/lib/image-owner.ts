import type { Session } from "./session";

export type ImageOwner = Pick<
  Session,
  "serverUrl" | "userId" | "credentialType" | "token"
>;

export function sameImageOwner(a: ImageOwner | null, b: ImageOwner | null) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.serverUrl === b.serverUrl &&
      a.userId === b.userId &&
      a.credentialType === b.credentialType &&
      a.token === b.token)
  );
}
