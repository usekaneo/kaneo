import { z } from "zod";
import { ApiError } from "../../errors/api-error";

const createdAppSchema = z.object({
  id: z.number().int().positive(),
  slug: z.string().min(1),
  name: z.string().min(1),
  owner: z.object({
    login: z.string().optional(),
    slug: z.string().optional(),
  }),
  client_id: z.string().min(1),
  client_secret: z.string().min(1),
  webhook_secret: z.string().min(1),
  pem: z.string().min(1),
});

/** Trades GitHub's one-time code for the new App's credentials. */
export async function exchangeCode(code: string) {
  try {
    const response = await fetch(
      `https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`,
      {
        method: "POST",
        headers: {
          accept: "application/vnd.github+json",
          "user-agent": "kaneo",
        },
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
    return createdAppSchema.parse(await response.json());
  } catch {
    // The response can hold credentials, so report nothing from it.
    throw new ApiError(502, {
      code: "GITHUB_SETUP_FAILED",
      message:
        "GitHub didn't return the new App. Start again, and delete the unused App on GitHub.",
    });
  }
}
