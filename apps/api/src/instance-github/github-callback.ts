import type { GenericEndpointContext } from "better-auth";
import { getOAuthState } from "better-auth/api";
import { and, eq, not, sql } from "drizzle-orm";
import db from "../database";
import { instanceGithubAppTable } from "../database/schema";
import {
  assertGithubAppCurrent,
  assertGithubSignInAvailable,
} from "./assert-github-sign-in-available";
import { getGithubSso } from "./github-sso";

type Context = Pick<GenericEndpointContext, "path" | "params"> | null;

function isGithubCallback(ctx: Context) {
  return ctx?.path === "/callback/:id" && ctx.params?.id === "github";
}

async function isLinking() {
  return Boolean((await getOAuthState())?.link);
}

/**
 * Sign-in can be turned off, or its App replaced, while someone is still on
 * GitHub. Check before every write their return makes: the user, the account,
 * and the session. Linking from an existing session only needs the App.
 */
export async function assertGithubCallbackAllowed(ctx: Context) {
  if (!isGithubCallback(ctx)) return;
  const { clientId } = getGithubSso();
  if (await isLinking()) await assertGithubAppCurrent(clientId);
  else await assertGithubSignInAvailable(clientId);
}

/**
 * GitHub only accepts a code from the App that asked for it, so a finished
 * link proves this App's credentials work.
 */
export async function recordGithubLink(
  account: { id?: string } | null,
  ctx: Context,
) {
  if (!account?.id || !isGithubCallback(ctx) || !(await isLinking())) return;
  const linked = instanceGithubAppTable.linkedAccountIds;
  await db
    .update(instanceGithubAppTable)
    .set({ linkedAccountIds: sql`array_append(${linked}, ${account.id})` })
    .where(
      and(
        eq(instanceGithubAppTable.clientId, getGithubSso().clientId),
        not(sql`${account.id} = any(${linked})`),
      ),
    );
}
