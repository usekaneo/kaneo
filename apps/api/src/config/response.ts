import { z } from "../openapi";
import { MANAGED_PROFILE_FIELDS } from "../utils/custom-oauth-env";

export const configSchema = z
  .object({
    isCloud: z.boolean(),
    instanceName: z.string().openapi({
      description: "Name shown in page titles and emails. Defaults to Kaneo.",
    }),
    disableRegistration: z.boolean(),
    disablePasswordRegistration: z.boolean(),
    disableEmailOtpSignIn: z.boolean(),
    hasPasswordFallback: z.boolean().openapi({
      description:
        "Whether to offer password sign-in next to email codes, so a mail server problem can't lock everyone out.",
    }),
    disableWorkspaceCreation: z.boolean(),
    disabledIntegrations: z.array(z.string()).openapi({
      description:
        "Integration provider types an administrator turned off, such as `slack`.",
    }),
    isDemoMode: z.boolean(),
    hasSmtp: z.boolean(),
    hasImageUploads: z.boolean().openapi({
      description:
        "Whether S3-compatible storage is configured, so task images and board backgrounds can be uploaded.",
    }),
    hasGithubSignIn: z.boolean(),
    hasGoogleSignIn: z.boolean(),
    hasDiscordSignIn: z.boolean(),
    hasCustomOAuth: z.boolean(),
    hasGuestAccess: z.boolean(),
    disableLoginForm: z.boolean(),
    customOAuthName: z.string().nullable().openapi({
      description:
        "Label for the custom OAuth provider on the sign-in page. Null means the generic SSO label.",
    }),
    customOAuthAutoLogin: z.boolean(),
    customOAuthLogoutUrl: z.string().nullable(),
    customOAuthManagedProfileFields: z
      .array(z.enum(MANAGED_PROFILE_FIELDS))
      .openapi({
        description:
          "Profile fields the custom OAuth/OIDC provider manages for people with a linked provider account.",
      }),
    customOAuthAccountUrl: z.string().nullable().openapi({
      description:
        "Account page of the custom OAuth/OIDC provider, where people change managed profile fields. Null when not configured.",
    }),
    billingEnabled: z.boolean(),
  })
  .openapi("Config");
