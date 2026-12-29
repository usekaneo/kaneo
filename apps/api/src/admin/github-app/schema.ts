import { z } from "../../openapi";

export const startSetupBody = z.object({
  organization: z
    .string()
    .trim()
    .regex(/^[a-z\d](?:-?[a-z\d]){0,38}$/i, "Enter a GitHub organization name")
    .nullable()
    .openapi({
      description:
        "The GitHub organization that will own the App, or null for the administrator's personal account.",
    }),
  allowOtherAccounts: z.boolean().openapi({
    description:
      "True lets other GitHub accounts install the App. False limits it to the owner.",
  }),
});
export type StartSetupInput = z.infer<typeof startSetupBody>;

export const setupSchema = z
  .object({
    url: z.string().openapi({
      description: "Submit `manifest` to this GitHub page as a form POST.",
    }),
    manifest: z.string(),
  })
  .openapi("GitHubAppSetup");

export const finishSetupBody = z.object({
  code: z.string().regex(/^[\w-]{1,200}$/),
  state: z.string().regex(/^[\w-]{20,200}$/),
});
export type FinishSetupInput = z.infer<typeof finishSetupBody>;

export const appParam = z.object({
  appId: z
    .string()
    .regex(/^\d{1,20}$/)
    .openapi({
      description:
        "The App to remove, so an old page can't remove its replacement.",
    }),
});

export const signInBody = z.object({
  appId: appParam.shape.appId,
  enabled: z.boolean(),
});

export const githubAppSettingsSchema = z
  .object({
    lockedByEnv: z.boolean().openapi({
      description:
        "True when `GITHUB_APP_ID` is set. It wins over a saved App.",
    }),
    signInLockedByEnv: z.boolean().openapi({
      description: "True when environment variables set GitHub sign-in.",
    }),
    publicUrl: z.boolean().openapi({
      description:
        "False when GitHub can't reach this instance's address, so an App can't be created.",
    }),
    connectedProjects: z.number().openapi({
      description: "Projects that stop syncing without the App.",
    }),
    githubOnlyUsers: z.number().openapi({
      description: "People with no password and no other sign-in provider.",
    }),
    app: z
      .object({
        appId: z.string(),
        name: z.string(),
        owner: z.string(),
        url: z.string(),
        settingsUrl: z.string().openapi({
          description: "Where the App's owner edits it on GitHub.",
        }),
        installUrl: z.string(),
        signInEnabled: z.boolean(),
        accountLinked: z.boolean().openapi({
          description:
            "Whether the caller has linked their GitHub account with this App, which sign-in needs first.",
        }),
        createdAt: z.string(),
      })
      .nullable(),
  })
  .openapi("GitHubAppSettings");
