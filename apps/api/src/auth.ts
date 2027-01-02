import { readClientIp } from "./utils/client-ip";
import { deleteNativeWorkspace } from "./workspace/lifecycle/delete-native-workspace";
import {
  revokeApiKeyConnections,
  revokeSessionConnections,
  revokeUserConnections,
  revokeWorkspaceConnections,
} from "./ws";
import { apiKey } from "@better-auth/api-key";
import {
  OTP_EXPIRY_SECONDS,
  setBrandNameResolver,
  setSavedSmtpResolver,
  sendMagicLinkEmail,
  sendOtpEmail,
  sendPasswordResetEmail,
  sendWorkspaceInvitationEmail,
} from "@kaneo/email";
import {
  ac,
  DEFAULT_ROLE_NAMES,
  defaultRolePayloads,
  owner,
} from "@kaneo/permissions";
import bcrypt from "bcryptjs";
import { betterAuth } from "better-auth";
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
  isAPIError,
} from "better-auth/api";
import {
  admin as adminPlugin,
  anonymous,
  bearer,
  deviceAuthorization,
  emailOTP,
  genericOAuth,
  lastLoginMethod,
  magicLink,
  openAPI,
  organization,
} from "better-auth/plugins";
import type { AccessControl } from "better-auth/plugins/access";
import type { UserWithAnonymous } from "better-auth/plugins/anonymous";
import { config } from "dotenv-mono";
import { eq, sql } from "drizzle-orm";
import {
  assertBackchannelLogoutEnv,
  resolveBackchannelLogoutConfig,
} from "./backchannel-logout/config";
import {
  rememberSignInSessionId,
  takeSignInSessionId,
} from "./backchannel-logout/sign-in-session-id";
import db, { schema } from "./database";
import { authDatabaseAdapter } from "./database/auth-adapter";
import {
  emailVerificationContext,
  signUpNeedsVerification,
} from "./instance-settings/email-verification-gate";
import {
  assertEmailSignInAvailable,
  isEmailSignInRequest,
} from "./instance-email/assert-email-sign-in-available";
import { getEmailStatus } from "./instance-email/get-email-status";
import { isEmailConfigured } from "./instance-email/is-email-configured";
import { resolveSavedDelivery } from "./instance-email/resolve-saved-delivery";
import { getInstanceSettings } from "./instance-settings/get-instance-settings";
import { readStoredSettings } from "./instance-settings/read-stored-settings";
import { lockedSessionRevocation } from "./utils/locked-session-revocation";
import { publishEvent } from "./events";
import { applyInvitationProjectAccess } from "./project-access/apply-invitation-project-access";
import { resolveInvitationProjectAccess } from "./project-access/resolve-invitation-project-access";
import { clearMemberProjectAccess } from "./project-access/clear-member-project-access";
import { isOwnerRole } from "./project-access/is-owner-role";
import { publishMemberProjects } from "./project-access/publish-member-projects";
import { handleMemberAdded } from "./workspace-members/handle-member-added";
import { handleMemberRemoved } from "./workspace-members/handle-member-removed";
import { handleOwnerPromoted } from "./workspace-members/handle-owner-promoted";
import { assertInvitationOwnerAllowed } from "./workspace-members/assert-invitation-owner-allowed";
import { assertStoredOwnerRoleSafe } from "./workspace-members/assert-stored-owner-role-safe";
import { assertNativeOwnerRoleSafe } from "./workspace-members/assert-native-owner-role-safe";
import { normalizeInvitationRole } from "./workspace-members/normalize-invitation-role";
import { hideInaccessibleInvitationProjects } from "./project-access/hide-inaccessible-invitation-projects";
import assertManagedProfileUnchanged from "./user/controllers/assert-managed-profile-unchanged";
import { hideInvitationsFromNonInviters } from "./utils/hide-invitations-from-non-inviters";
import { assertOwnerInvitationResendAllowed } from "./utils/assert-owner-invitation-resend-allowed";
import {
  assertNativeAuthApiKeyAllowed,
  nativeAuthApiKey,
} from "./utils/native-auth-api-key";
import {
  assertNativeOrganizationReadAllowed,
  readableNativeOrganizations,
} from "./utils/native-organization-read-access";
import { assertNativeOrganizationActive } from "./workspace/archive/assert-native-organization-active";
import { dropArchivedInvitations } from "./workspace/archive/drop-archived-invitations";
import { satisfies } from "./utils/role-permissions";
import { captureAuthAdminAudit } from "./admin/audit/capture-auth-admin-audit";
import { recordAuthAdminAudit } from "./admin/audit/record-auth-admin-audit";
import { assertKnownInstanceRoles } from "./admin/roles/assert-known-instance-roles";
import clearEmailVerificationOnAdminChange from "./user/controllers/clear-email-verification-on-admin-change";
import deleteAccountData from "./user/controllers/delete-account-data";
import prepareAdminUserRemoval from "./user/controllers/prepare-admin-user-removal";
import refreshManagedProfile from "./user/controllers/refresh-managed-profile";
import { getAuthEmailSubjects } from "./utils/auth-email-subjects";
import { resolveAuthSecret } from "./utils/auth-secret";
import {
  canSendSignInEmail,
  checkRegistrationAllowed,
  userExistsByEmail,
} from "./utils/check-registration-allowed";
import { checkWorkspaceName } from "./utils/check-workspace-name";
import { checkWorkspaceRoleName } from "./utils/check-workspace-role-name";
import {
  assertCustomOAuthEnv,
  parseEmailVerifiedClaim,
  parseManagedProfileFields,
} from "./utils/custom-oauth-env";
import {
  isCustomOAuthEmailVerified,
  mapCustomOAuthProfileToUser,
} from "./utils/custom-oauth-profile";
import {
  isCustomOAuthCallback,
  rememberCustomOAuthProfile,
  takeCustomOAuthProfile,
} from "./utils/custom-oauth-sign-in";
import { resolveFileSecret } from "./utils/file-secret";
import { generateDemoName } from "./utils/generate-demo-name";
import { getEmailRequestContext } from "./utils/email-request-context";
import { getDefaultCookieAttributes } from "./utils/get-default-cookie-attributes";
import { getInvitationEmailSubject } from "./utils/get-invitation-email-subject";
import {
  getInvitationRoleLabel,
  getWorkspaceInvitationEmailCopy,
} from "./utils/get-workspace-invitation-email-copy";
import { getGithubSsoOAuthCredentials } from "./utils/github-sso-env";
import { hasInstanceAdminRole } from "./utils/instance-admin-role";
import {
  hasRegisteredUsers,
  promoteInitialAdministrator,
} from "./utils/instance-bootstrap";
import { isCloud } from "./utils/is-cloud";
import { isDisposableEmail } from "./utils/is-disposable-email";
import { isLocalSignInPath } from "./utils/is-local-sign-in-path";
import { trackPasswordResetDelivery } from "./utils/password-reset-delivery";
import {
  buildOtpSignInLink,
  createOtpSignInLinkToken,
  otpSignInLinkIdentifier,
  serializeOtpSignInLinkPayload,
} from "./utils/otp-sign-in-link";
import {
  assertEmailCodeRecipientAllowed,
  assertGuestRegistrationAllowed,
  assertUserRegistrationAllowed,
  normalizeInvitationId,
} from "./utils/registration-policy";
import { queueSignInEmail } from "./utils/sign-in-email-tasks";
import { authCaptchaPaths, verifyTurnstile } from "./utils/verify-turnstile";

config();

setBrandNameResolver(async () => (await getInstanceSettings()).instanceName);
setSavedSmtpResolver(resolveSavedDelivery);

const githubSso = getGithubSsoOAuthCredentials();

// Only the environment can be read at startup. The database setting is
// enforced when the user row is created (`assertUserRegistrationAllowed`).
const isPasswordRegistrationDisabledByEnv =
  process.env.DISABLE_PASSWORD_REGISTRATION === "true";
const isLoginFormDisabled = process.env.DISABLE_LOGIN_FORM === "true";
const isEmailOtpSignInDisabled =
  process.env.DISABLE_EMAIL_OTP_SIGN_IN === "true";

const apiUrl = process.env.KANEO_API_URL || "http://localhost:1337";
const clientUrl = process.env.KANEO_CLIENT_URL || "http://localhost:5173";

const parsedApiUrl = URL.parse(apiUrl);
const apiOrigin =
  parsedApiUrl && `${parsedApiUrl.protocol}//${parsedApiUrl.host}`;
const baseURLWithoutPath = apiOrigin ?? apiUrl.split("/").slice(0, 3).join("/");
const trustedOrigins =
  apiOrigin && apiOrigin !== clientUrl ? [clientUrl, apiOrigin] : [clientUrl];

const authSecret = (() => {
  try {
    return resolveAuthSecret();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
})();

try {
  assertCustomOAuthEnv();
  assertBackchannelLogoutEnv();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

async function getUserLocale(email: string) {
  const address = email.trim();
  if (!address) return null;

  const [user] = await db
    .select({ locale: schema.userTable.locale })
    .from(schema.userTable)
    .where(eq(schema.userTable.email, address))
    .limit(1);
  if (user) return user.locale ?? null;

  const matches = await db
    .select({ locale: schema.userTable.locale })
    .from(schema.userTable)
    .where(
      eq(
        sql`lower(${schema.userTable.email} COLLATE "C")`,
        sql`lower(${address} COLLATE "C")`,
      ),
    )
    .limit(2);

  return matches.length === 1 ? (matches[0]?.locale ?? null) : null;
}

async function isEmailCodeSignInAvailable() {
  if (isEmailOtpSignInDisabled || isLoginFormDisabled) return false;
  const { configured, codeSignIn } = await getEmailStatus();
  return configured && codeSignIn;
}

// Reads settings at call time (not module scope) so tests can change them.
async function shouldDeliverSignInEmail(email: string) {
  const settings = await getInstanceSettings();
  if (!settings.passwordRegistrationEnabled) {
    return userExistsByEmail(email);
  }
  if (!settings.registrationEnabled) {
    // Mirror `assertUserRegistrationAllowed`: the first non-guest user can
    // always complete initial instance setup.
    if (!(await hasRegisteredUsers())) {
      return true;
    }
    return canSendSignInEmail(email);
  }
  return true;
}

function getDeviceAuthClientIds(): Set<string> {
  const raw = process.env.DEVICE_AUTH_CLIENT_IDS?.trim();
  if (raw) {
    return new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
  }
  return new Set(["kaneo-cli", "kaneo-mcp"]);
}

function getDeviceAuthVerificationUri(): string {
  const base = clientUrl.replace(/\/$/, "");
  return `${base}/device`;
}

export const auth = betterAuth({
  baseURL: baseURLWithoutPath,
  trustedOrigins,
  secret: authSecret,
  basePath: "/api/auth",
  database: authDatabaseAdapter({
    provider: "pg",
    schema: {
      ...schema,
      user: schema.userTable,
      account: schema.accountTable,
      session: schema.sessionTable,
      verification: schema.verificationTable,
      workspace: schema.workspaceTable,
      workspace_member: schema.workspaceUserTable,
      invitation: schema.invitationTable,
      workspace_role: schema.workspaceRoleTable,
      team: schema.teamTable,
      teamMember: schema.teamMemberTable,
      apikey: schema.apikeyTable,
      deviceCode: schema.deviceCodeTable,
    },
  }),
  user: {
    additionalFields: {
      locale: {
        type: "string",
        input: true,
        required: false,
      },
      emailVerificationRequired: {
        type: "boolean",
        input: false,
        required: false,
        defaultValue: false,
        returned: false,
      },
    },
    deleteUser: {
      enabled: true,
      beforeDelete: async (user) => {
        await deleteAccountData(user.id);
      },
    },
  },
  account: {
    accountLinking: {
      // Require the provider's verified-email claim for implicit linking;
      // configuration alone must not make an unverified identity trusted.
      enabled: true,
      allowDifferentEmails: true,
      // Only link to an existing local account after its email has been
      // verified. Without this check, an attacker could pre-register a victim's
      // email with a password account and retain access after the victim signs
      // in through a trusted OAuth/OIDC provider.
      requireLocalEmailVerified: true,
    },
  },
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 60,
    sendResetPassword: async ({ user, url }, request) => {
      const requestContext = getEmailRequestContext(request?.headers);
      // Keep SMTP latency out of the response so it cannot reveal accounts.
      trackPasswordResetDelivery(
        getUserLocale(user.email).then((locale) =>
          sendPasswordResetEmail(
            user.email,
            (name) => getAuthEmailSubjects(locale, name).passwordResetSubject,
            {
              resetLink: url,
              userName: user.name,
              locale,
              ...requestContext,
            },
          ),
        ),
      );
    },
    password: {
      hash: async (password) => {
        return await bcrypt.hash(password, 10);
      },
      verify: async ({ hash, password }) => {
        return await bcrypt.compare(password, hash);
      },
    },
  },
  socialProviders: {
    github: {
      clientId: githubSso.clientId,
      clientSecret: githubSso.clientSecret,
      scope: ["user:email"],
    },
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    },
    discord: {
      clientId: process.env.DISCORD_CLIENT_ID || "",
      clientSecret: process.env.DISCORD_CLIENT_SECRET || "",
    },
  },
  plugins: [
    lockedSessionRevocation,
    ...(process.env.DISABLE_GUEST_ACCESS !== "true"
      ? [
          anonymous({
            generateName: async () => generateDemoName(),
            emailDomainName: "kaneo.app",
          }),
        ]
      : []),
    lastLoginMethod(),
    magicLink({
      disableSignUp: isPasswordRegistrationDisabledByEnv,
      sendMagicLink: async ({ email, url }, ctx) => {
        const requestContext = getEmailRequestContext(
          ctx?.request?.headers ?? ctx?.headers,
        );
        queueSignInEmail(async () => {
          if (!(await shouldDeliverSignInEmail(email))) {
            return;
          }
          const locale = await getUserLocale(email);
          await sendMagicLinkEmail(
            email,
            (name) => getAuthEmailSubjects(locale, name).magicLinkSubject,
            {
              magicLink: url,
              locale,
              ...requestContext,
            },
          );
        });
      },
    }),
    ...(isEmailOtpSignInDisabled
      ? []
      : [
          emailOTP({
            expiresIn: OTP_EXPIRY_SECONDS,
            disableSignUp: isPasswordRegistrationDisabledByEnv,
            async sendVerificationOTP({ email, otp, type }, ctx) {
              if (type === "sign-in") {
                const requestContext = getEmailRequestContext(
                  ctx?.request?.headers ?? ctx?.headers,
                );
                const internalAdapter = ctx?.context.internalAdapter;
                const baseURL = ctx?.context.baseURL;
                queueSignInEmail(async () => {
                  if (!(await shouldDeliverSignInEmail(email))) {
                    return;
                  }
                  const locale = await getUserLocale(email);
                  let signInLink: string | undefined;
                  if (internalAdapter && baseURL) {
                    const token = createOtpSignInLinkToken();
                    const stored =
                      await internalAdapter.createVerificationValue({
                        identifier: otpSignInLinkIdentifier(token),
                        value: serializeOtpSignInLinkPayload(email, otp),
                        expiresAt: new Date(
                          Date.now() + OTP_EXPIRY_SECONDS * 1000,
                        ),
                      });
                    if (stored) {
                      signInLink = buildOtpSignInLink(baseURL, token);
                    }
                  }
                  await sendOtpEmail(
                    email,
                    (name) =>
                      getAuthEmailSubjects(locale, name).otpSubject(otp),
                    {
                      otp,
                      signInLink,
                      locale,
                      ...requestContext,
                    },
                  );
                });
              }
            },
          }),
        ]),
    organization({
      // `ac` is created with a narrow `statement` shape (project/task/label/
      // workspace + the default org statements), which makes its inferred
      // `newRole` generic incompatible with better-auth's looser
      // `AccessControl` type. Widen via an explicit cast so the plugin
      // accepts our custom statement.
      ac: ac as unknown as AccessControl,
      // Only `owner` stays static so its permissions can never be edited away
      // from the workspace creator. `viewer`, `member`, and `admin` are
      // seeded into `workspace_role` per workspace and resolved via
      // dynamic access control, so admins can fully override (replace) their
      // permissions per workspace. See `seedDefaultWorkspaceRoles` + the
      // afterCreateOrganization hook.
      roles: { owner },
      dynamicAccessControl: {
        enabled: true,
        maximumRolesPerOrganization: 25,
      },
      teams: {
        enabled: true,
        maximumTeams: 10,
        allowRemovingAllTeams: false,
      },
      schema: {
        organization: {
          modelName: "workspace",
          additionalFields: {
            // in metadata
            description: {
              type: "string",
              input: true,
              required: false,
            },
          },
        },
        member: {
          modelName: "workspace_member",
          fields: {
            organizationId: "workspaceId",
            createdAt: "joinedAt",
          },
        },
        invitation: {
          modelName: "invitation",
          fields: {
            organizationId: "workspaceId",
          },
          additionalFields: {
            projectAccess: {
              type: "string",
              input: true,
              required: false,
              defaultValue: "all",
            },
            projectIds: {
              type: "string[]",
              input: true,
              required: false,
              defaultValue: [],
            },
          },
        },
        organizationRole: {
          modelName: "workspace_role",
          fields: {
            organizationId: "workspaceId",
          },
        },
        team: {
          modelName: "team",
          fields: {
            organizationId: "workspaceId",
          },
        },
      },
      // When workspace creation is restricted (instance setting or
      // `DISABLE_WORKSPACE_CREATION`), only instance admins
      // (role list includes "admin") may create workspaces — mirrors the
      // implicit-exemption shape of `DISABLE_REGISTRATION` above. This
      // check runs before any workspace membership exists, so only the
      // instance-wide role is meaningful here; per-workspace roles
      // (owner/admin/member/viewer) don't apply until after a workspace
      // is joined.
      //
      // Read the current instance role rather than a session's user snapshot,
      // which can predate first-user promotion or an administrator's changes.
      allowUserToCreateOrganization: async (user) => {
        if (!(await getInstanceSettings()).workspaceCreationRestricted)
          return true;
        const [freshUser] = await db
          .select({ role: schema.userTable.role })
          .from(schema.userTable)
          .where(eq(schema.userTable.id, user.id));
        return hasInstanceAdminRole(freshUser?.role);
      },
      // Better Auth defaults this to `true`, which blocks any user whose email
      // is not verified from accepting/rejecting an invitation. Kaneo does not
      // verify emails on signup (and guest/anonymous users are unverified by
      // design), so leaving the default on breaks invitation acceptance for
      // everyone. The invitation link id is the actual secret here, so gate on
      // that rather than on email verification.
      requireEmailVerificationOnInvitation: false,
      organizationHooks: {
        beforeCreateOrganization: async ({ organization }) => {
          const check = checkWorkspaceName(organization.name ?? "");
          if (!check.ok) {
            throw new APIError("BAD_REQUEST", {
              code: "INVALID_WORKSPACE_NAME",
              message: check.reason,
            });
          }
        },
        afterCreateOrganization: async ({ organization, user }) => {
          // Seed the editable default roles for this workspace. Each
          // role's permissions are derived from the compiled-in defaults
          // in `@kaneo/permissions`; admins can later replace them in the
          // Roles UI. We skip names that somehow already exist (this hook
          // is best-effort idempotent; the boot-time backfill is the
          // belt-and-braces path).
          try {
            const existing = await db
              .select({ role: schema.workspaceRoleTable.role })
              .from(schema.workspaceRoleTable)
              .where(
                eq(schema.workspaceRoleTable.workspaceId, organization.id),
              );
            const taken = new Set(existing.map((r) => r.role));
            const now = new Date();
            const rows = DEFAULT_ROLE_NAMES.filter(
              (name) => !taken.has(name),
            ).map((name) => ({
              workspaceId: organization.id,
              role: name,
              permission: JSON.stringify(defaultRolePayloads[name]),
              createdAt: now,
              updatedAt: now,
            }));
            if (rows.length > 0) {
              await db
                .insert(schema.workspaceRoleTable)
                .values(rows)
                .onConflictDoNothing();
            }
          } catch (error) {
            console.error(
              "Failed to seed default workspace roles for workspace",
              organization.id,
              error,
            );
          }

          publishEvent("workspace.created", {
            workspaceId: organization.id,
            workspaceName: organization.name,
            ownerEmail: user.name,
            ownerId: user.id,
          });
        },
        beforeCreateInvitation: async ({ invitation }) => {
          const role =
            normalizeInvitationRole(invitation.role) ?? invitation.role;
          await assertInvitationOwnerAllowed({ ...invitation, role });
          const access = await resolveInvitationProjectAccess({
            ...invitation,
            role,
          });
          return { data: { ...access, role } };
        },
        beforeAcceptInvitation: async ({ invitation, user }) => {
          assertStoredOwnerRoleSafe(invitation.role);
          await applyInvitationProjectAccess(invitation, user.id);
        },
        afterAcceptInvitation: async ({ member }) => {
          await publishMemberProjects(
            member.organizationId,
            member.userId,
          ).catch((error) => {
            console.error("Project member refresh failed:", error);
          });
        },
        afterUpdateMemberRole: async ({ member }) => {
          if (isOwnerRole(member.role)) {
            await handleOwnerPromoted(member.organizationId, member.userId);
          }
        },
        afterAddMember: async ({ member }) => {
          if (member?.organizationId) {
            await handleMemberAdded(member.organizationId, member.userId);
          }
        },
        afterRemoveMember: async ({ member, user }) => {
          if (member?.organizationId) {
            await handleMemberRemoved({
              workspaceId: member.organizationId,
              userId: member.userId,
              userRole: user.role,
            });
          }
        },
      },
      async sendInvitationEmail(data) {
        const inviteLink = `${process.env.KANEO_CLIENT_URL}/invitation/accept/${data.id}`;
        const locale = await getUserLocale(data.email);
        const copy = getWorkspaceInvitationEmailCopy(locale);

        const result = await sendWorkspaceInvitationEmail(
          data.email,
          (name) =>
            getInvitationEmailSubject(
              locale,
              data.inviter.user.name,
              data.organization.name,
              name,
            ),
          {
            inviterEmail: data.inviter.user.email,
            inviterName: data.inviter.user.name,
            workspaceName: data.organization.name,
            invitationLink: inviteLink,
            to: data.email,
            locale,
            role: getInvitationRoleLabel(locale, data.role),
            expiresAt: data.invitation.expiresAt,
            copy,
          },
        );

        if (
          result?.success === false &&
          result.reason === "SMTP_NOT_CONFIGURED"
        ) {
          console.warn(
            "Invitation created but email not sent due to SMTP not being configured",
          );
          return;
        }
      },
    }),
    genericOAuth({
      config: [
        {
          providerId: "custom",
          // Existing installations register this URL with their identity provider.
          redirectURI: `${baseURLWithoutPath}/api/auth/oauth2/callback/custom`,
          accountSubject: ({ profile }) =>
            profile.id !== undefined && profile.id !== null && profile.id !== ""
              ? profile.id
              : (profile.sub ?? ""),
          clientId: process.env.CUSTOM_OAUTH_CLIENT_ID || "",
          clientSecret: resolveFileSecret("CUSTOM_OAUTH_CLIENT_SECRET"),
          authorizationUrl:
            process.env.CUSTOM_OAUTH_AUTHORIZATION_URL || undefined,
          tokenUrl: process.env.CUSTOM_OAUTH_TOKEN_URL || undefined,
          userInfoUrl: process.env.CUSTOM_OAUTH_USER_INFO_URL || undefined,
          scopes: process.env.CUSTOM_OAUTH_SCOPES?.split(",")
            .map((s) => s.trim())
            .filter(Boolean) || ["profile", "email"],
          responseType: process.env.CUSTOM_OAUTH_RESPONSE_TYPE || "code",
          discoveryUrl: process.env.CUSTOM_OAUTH_DISCOVERY_URL || undefined,
          pkce: process.env.CUSTOM_AUTH_PKCE !== "false",
          mapProfileToUser: (profile) => {
            rememberCustomOAuthProfile(profile);
            const verifiedClaim = parseEmailVerifiedClaim();
            return {
              ...mapCustomOAuthProfileToUser(
                profile,
                parseManagedProfileFields(),
              ),
              ...(verifiedClaim
                ? {
                    emailVerified: isCustomOAuthEmailVerified(
                      profile,
                      verifiedClaim,
                    ),
                  }
                : {}),
            };
          },
        },
      ],
    }),
    bearer(),
    apiKey({
      enableSessionForAPIKeys: true,
      apiKeyHeaders: "x-api-key",
      rateLimit: {
        enabled: true,
        maxRequests: 100,
        timeWindow: 60 * 1000,
      },
    }),
    deviceAuthorization({
      verificationUri: getDeviceAuthVerificationUri(),
      validateClient: async (clientId) =>
        getDeviceAuthClientIds().has(clientId),
    }),
    adminPlugin({
      defaultRole: "user",
      adminRoles: ["admin"],
    }),
    openAPI(),
  ],
  session: {
    additionalFields: {
      oidcSid: {
        type: "string",
        required: false,
        input: false,
        returned: false,
      },
    },
    cookieCache: {
      // Consult the session store on every request so password recovery
      // immediately rejects revoked cookies, including caches issued before upgrade.
      enabled: false,
    },
  },
  rateLimit: {
    // Enable in cloud; self-hosted instances opt in by setting KANEO_CLOUD.
    // Default better-auth rate-limit only kicks in for production; we keep the
    // global limits conservative and tighten signup/invite via customRules.
    enabled: isCloud(),
    window: 10,
    max: 100,
    customRules: {
      "/sign-up/email": { window: 60, max: 3 },
      "/sign-in/anonymous": { window: 60, max: 3 },
      "/organization/invite-member": { window: 60, max: 5 },
    },
  },
  databaseHooks: {
    user: {
      delete: {
        after: async (user, ctx) => {
          // Anonymous linking deletes the old identity after issuing a new
          // session. The replacement account must retain its authentication.
          if (
            (user as Partial<UserWithAnonymous>).isAnonymous &&
            ctx?.context.newSession &&
            ctx.context.newSession.user.id !== user.id
          )
            return;
          await revokeUserConnections(user.id);
        },
      },
      update: {
        before: async (user, ctx) => {
          if (
            (ctx?.path === "/admin/set-role" ||
              ctx?.path === "/admin/update-user") &&
            Object.hasOwn(user, "role") &&
            ctx.body?.userId === ctx.context.session?.user.id
          ) {
            throw new APIError("BAD_REQUEST", {
              code: "YOU_CANNOT_CHANGE_YOUR_OWN_ROLE",
              message: "You cannot change your own role.",
            });
          }
          await assertManagedProfileUnchanged(user, ctx);
          return clearEmailVerificationOnAdminChange(user, ctx);
        },
      },
      create: {
        before: async (user, ctx) => {
          await assertUserRegistrationAllowed(
            user as Partial<UserWithAnonymous> & { email: string },
            {
              path: ctx?.path,
              invitationId:
                ctx?.body?.invitationId ||
                ctx?.query?.invitationId ||
                ctx?.headers?.get("x-invitation-id"),
            },
          );
          if ((user as Partial<UserWithAnonymous>).isAnonymous) return;
          // Every sign-up path (password, email code, OAuth/OIDC) gets the
          // default role. better-auth's admin endpoint sets its own role.
          if (ctx?.path === "/admin/create-user") return;
          return {
            data: {
              role: (await readStoredSettings()).defaultRole,
              ...((await signUpNeedsVerification(ctx?.path))
                ? { emailVerificationRequired: true }
                : {}),
            },
          };
        },
        after: async (user) => {
          // The anonymous() plugin creates ephemeral users for guest
          // access; never promote one to instance admin even if no
          // real admin exists yet. `isAnonymous` is contributed by the
          // anonymous plugin's `additionalFields` and isn't part of the
          // base User type, so we narrow through `UserWithAnonymous`.
          const userWithAnonymous = user as Partial<UserWithAnonymous>;
          if (userWithAnonymous.isAnonymous) {
            return;
          }

          await promoteInitialAdministrator(user.id);
        },
      },
    },
    account: {
      create: {
        before: async (account, ctx) => {
          rememberSignInSessionId(account.idToken, ctx);
        },
      },
      update: {
        before: async (account, ctx) => {
          rememberSignInSessionId(account.idToken, ctx);
        },
      },
    },
    session: {
      create: {
        before: async (_session, ctx) => {
          const oidcSid = takeSignInSessionId(ctx);
          if (oidcSid) return { data: { oidcSid } };
        },
      },
      delete: {
        // Sign-out, revoking other sessions, password resets and deactivation
        // all end sessions here; close their realtime connections right away.
        after: async (session) => {
          await revokeSessionConnections(session.userId, [session.id]);
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(
      async (
        ctx,
      ): Promise<
        | void
        | Awaited<ReturnType<typeof deleteNativeWorkspace>>
        | Awaited<ReturnType<typeof emailVerificationContext>>
      > => {
        // Runs before provider hooks can turn a key into its owner's session.
        await assertNativeAuthApiKeyAllowed(ctx);
        let organizationViewer: {
          user: { id: string };
          session: {
            id?: string;
            activeOrganizationId?: unknown;
            activeTeamId?: unknown;
          };
        } | null = null;
        if (ctx.path.startsWith("/organization/")) {
          const key = nativeAuthApiKey(ctx);
          // Resolve real bearer sessions through the provider's bearer hook as
          // well as cookies. The nested /get-session call does not enter here.
          organizationViewer = key
            ? { user: { id: key.userId }, session: {} }
            : await auth.api.getSession({ headers: new Headers(ctx.headers) });
          // First, so members of an archived workspace get its stable code.
          await assertNativeOrganizationActive(ctx, organizationViewer);
          await assertNativeOrganizationReadAllowed(ctx, organizationViewer);
        }
        if (ctx.path === "/organization/delete") {
          // This short-circuits the provider endpoint; retain its key usage check.
          if (nativeAuthApiKey(ctx)) {
            const session = await auth.api.getSession({
              headers: new Headers(ctx.headers),
            });
            if (!session) throw new APIError("UNAUTHORIZED");
          }
          return ctx.json(
            await deleteNativeWorkspace(
              ctx.body?.organizationId,
              organizationViewer?.user.id,
              {
                ipAddress: readClientIp(new Headers(ctx.headers)),
                userAgent: ctx.headers?.get("user-agent") ?? null,
              },
            ),
          );
        }
        await assertKnownInstanceRoles(ctx);
        // Before removal prep deletes account data the entry needs to name.
        await captureAuthAdminAudit(ctx, (headers) =>
          auth.api.getSession({ headers, query: { disableRefresh: true } }),
        );
        if (ctx.path === "/admin/remove-user") {
          await prepareAdminUserRemoval(ctx);
        }

        if (
          ctx.path === "/organization/create-role" &&
          typeof ctx.body?.role === "string"
        ) {
          const check = checkWorkspaceRoleName(ctx.body.role);
          if (!check.ok) {
            throw new APIError("BAD_REQUEST", {
              code: "INVALID_ROLE_NAME",
              message: check.reason,
            });
          }
        }
        if (
          ctx.path === "/organization/update-role" &&
          typeof ctx.body?.data?.roleName === "string"
        ) {
          const check = checkWorkspaceRoleName(ctx.body.data.roleName);
          if (!check.ok) {
            throw new APIError("BAD_REQUEST", {
              code: "INVALID_ROLE_NAME",
              message: check.reason,
            });
          }
        }

        if (
          ctx.path === "/organization/invite-member" ||
          ctx.path === "/organization/remove-member"
        ) {
          const workspaceId =
            ctx.body?.organizationId ||
            organizationViewer?.session.activeOrganizationId;
          if (organizationViewer && typeof workspaceId === "string") {
            await assertNativeOwnerRoleSafe(
              organizationViewer.user.id,
              workspaceId,
            );
          }
        }

        if (ctx.path === "/organization/invite-member") {
          // This hook runs before validation. Normalize only valid role shapes,
          // including arrays; the provider still validates role names and auth.
          // Resends bypass beforeCreateInvitation and must pass this check too.
          const role = normalizeInvitationRole(ctx.body?.role);
          if (role !== undefined && ctx.body) {
            ctx.body.role = role;
          }
          if (ctx.body?.resend === true && typeof ctx.body.email === "string") {
            const viewer = organizationViewer;
            const workspaceId =
              ctx.body.organizationId || viewer?.session.activeOrganizationId;
            if (viewer && typeof workspaceId === "string") {
              await assertOwnerInvitationResendAllowed(
                viewer.user.id,
                workspaceId,
                ctx.body.email,
              );
            }
          }
          // Better Auth swallows email failures in runInBackgroundOrAwait.
          // Invitation callers need the delivery result, including on resend.
          ctx.context.runInBackgroundOrAwait = async (promise) => {
            try {
              await promise;
            } catch {
              throw new APIError("BAD_GATEWAY", {
                code: "INVITATION_EMAIL_FAILED",
                message:
                  "Invitation saved, but email delivery failed. Check SMTP settings and resend the invitation.",
              });
            }
          };
        }

        if (isLoginFormDisabled && isLocalSignInPath(ctx.path)) {
          throw new APIError("FORBIDDEN", {
            code: "LOCAL_SIGN_IN_DISABLED",
            message:
              "Local sign-in is disabled. Please use a configured social or OIDC sign-in method.",
          });
        }

        if (
          ctx.path === "/request-password-reset" &&
          !(await isEmailConfigured())
        ) {
          throw new APIError("FORBIDDEN", {
            code: "EMAIL_DELIVERY_NOT_CONFIGURED",
            message: "Password reset requires email delivery to be configured.",
          });
        }

        if (
          ((ctx.path === "/callback/:id" &&
            ctx.params?.id === "custom" &&
            !isCustomOAuthCallback()) ||
            (ctx.path === "/sign-in/social" &&
              ctx.body?.provider === "custom" &&
              ctx.body?.idToken)) &&
          (parseManagedProfileFields().length > 0 ||
            resolveBackchannelLogoutConfig().enabled)
        ) {
          throw new APIError("NOT_FOUND");
        }
        if (ctx.path === "/sign-in/anonymous") {
          await assertGuestRegistrationAllowed();
        }

        if (authCaptchaPaths.has(ctx.path)) {
          const verdict = await verifyTurnstile(
            ctx.headers?.get("x-turnstile-token") ?? ctx.body?.turnstileToken,
          );
          if (!verdict.ok)
            throw new APIError("FORBIDDEN", {
              code: "CAPTCHA_FAILED",
              message: verdict.reason,
            });
        }

        if (isEmailSignInRequest(ctx.path, ctx.body?.type)) {
          await assertEmailSignInAvailable();
        }
        if (
          (ctx.path === "/email-otp/send-verification-otp" &&
            ctx.body?.type === "sign-in") ||
          ctx.path === "/sign-in/magic-link"
        ) {
          await assertEmailCodeRecipientAllowed(ctx.body?.email);
        }

        // Block invite-member calls on cloud from anonymous users or to
        // disposable-email addresses. The 2026-05-28 incident saw ~14k phishing
        // invites sent from throwaway disposable-email signups; gating here
        // shuts that path off without affecting self-hosted instances.
        if (ctx.path === "/organization/invite-member" && isCloud()) {
          // `before` hooks don't auto-populate ctx.context.session; load it
          // explicitly. `disableRefresh` keeps this gate cheap: we only need
          // the user record, not a session refresh side-effect.
          const session = await getSessionFromCtx(ctx, {
            disableRefresh: true,
          }).catch(() => null);
          const sessionUser = session?.user as
            | { isAnonymous?: boolean | null }
            | undefined;
          if (sessionUser?.isAnonymous) {
            throw new APIError("FORBIDDEN", {
              code: "GUEST_INVITATIONS_NOT_ALLOWED",
              message: "Guest accounts may not send workspace invitations.",
            });
          }
          const inviteeEmail = (ctx.body?.email as string | undefined) ?? "";
          if (inviteeEmail && isDisposableEmail(inviteeEmail)) {
            throw new APIError("BAD_REQUEST", {
              code: "DISPOSABLE_EMAIL_NOT_ALLOWED",
              message:
                "Invitations to disposable-email addresses are not allowed.",
            });
          }
        }

        const verification = await emailVerificationContext(ctx);

        const isSignUpPath =
          ctx.path === "/sign-up/email" ||
          ctx.path.startsWith("/callback/") ||
          ctx.path.startsWith("/sign-in/social");

        if (!isSignUpPath) {
          return verification;
        }

        const isInstanceAdminSetup = !(await hasRegisteredUsers());
        const settings = await getInstanceSettings();

        if (ctx.path === "/sign-up/email") {
          if (!settings.passwordRegistrationEnabled && !isInstanceAdminSetup) {
            throw new APIError("FORBIDDEN", {
              code: "PASSWORD_REGISTRATION_DISABLED",
              message:
                "Password registration is currently disabled. Please use a configured social or OIDC sign-in method.",
            });
          }

          if (
            isCloud() &&
            !isInstanceAdminSetup &&
            (await isEmailCodeSignInAvailable())
          ) {
            throw new APIError("FORBIDDEN", {
              code: "EMAIL_CODE_REGISTRATION_REQUIRED",
              message: "Create your account with an email code.",
            });
          }
        }

        if (settings.registrationEnabled || isInstanceAdminSetup) {
          return verification;
        }

        const email =
          ctx.body?.email ||
          ctx.query?.email ||
          ctx.headers?.get("x-invitation-email");
        const invitationId = normalizeInvitationId(
          ctx.body?.invitationId ||
            ctx.query?.invitationId ||
            ctx.headers?.get("x-invitation-id"),
        );

        if (ctx.path === "/sign-up/email") {
          const result = await checkRegistrationAllowed(email, invitationId);
          if (!result.allowed) {
            throw new APIError("FORBIDDEN", {
              code: "REGISTRATION_NOT_ALLOWED",
              message: result.reason,
            });
          }
        }
        return verification;
      },
    ),
    after: createAuthMiddleware(async (ctx) => {
      await recordAuthAdminAudit(ctx);
      if (ctx.path === "/api-key/delete" && !isAPIError(ctx.context.returned)) {
        const keyId = (ctx.body as { keyId?: unknown } | undefined)?.keyId;
        // better-auth only deletes the caller's own keys.
        const viewer = await getSessionFromCtx(ctx);
        if (viewer && typeof keyId === "string")
          await revokeApiKeyConnections(viewer.user.id, [keyId]);
      }
      if (
        ctx.path === "/organization/list-user-invitations" &&
        Array.isArray(ctx.context.returned)
      ) {
        await dropArchivedInvitations(
          ctx.context.returned as { organizationId?: unknown }[],
        );
      }
      if (
        (ctx.path === "/organization/list" ||
          ctx.path === "/organization/list-user-teams") &&
        Array.isArray(ctx.context.returned)
      ) {
        const viewer = await getSessionFromCtx(ctx);
        if (viewer) {
          const organizations = ctx.context.returned as {
            id: string;
            organizationId?: string;
          }[];
          const visible = await readableNativeOrganizations(
            viewer.user.id,
            organizations.map(
              (workspace) => workspace.organizationId ?? workspace.id,
            ),
          );
          organizations.splice(
            0,
            organizations.length,
            ...organizations.filter((workspace) =>
              visible.has(workspace.organizationId ?? workspace.id),
            ),
          );
        }
      }
      if (
        ctx.path === "/organization/list-invitations" ||
        ctx.path === "/organization/get-full-organization" ||
        ctx.path === "/organization/invite-member"
      ) {
        const single = ctx.path === "/organization/invite-member";
        const viewer = await getSessionFromCtx(ctx);
        const returned = ctx.context.returned as
          | { invitations?: unknown }
          | unknown[]
          | null;
        const created = returned as {
          id?: unknown;
          organizationId?: unknown;
          role?: unknown;
        } | null;
        const invitations = single
          ? typeof created?.id === "string" &&
            typeof created.organizationId === "string" &&
            typeof created.role === "string"
            ? [created]
            : undefined
          : Array.isArray(returned)
            ? returned
            : returned?.invitations;
        if (viewer) {
          const scope = nativeAuthApiKey(ctx)?.permissions;
          if (
            scope &&
            !satisfies(scope, { invitation: ["create"] }) &&
            Array.isArray(invitations)
          ) {
            invitations.splice(0, invitations.length);
          }
          await hideInvitationsFromNonInviters(viewer.user, invitations);
          // Resending returns the existing invitation's role, which may
          // differ from the role Better Auth authorized in the request.
          if (
            single &&
            Array.isArray(invitations) &&
            invitations.length === 0
          ) {
            throw new APIError("FORBIDDEN", {
              code: "YOU_ARE_NOT_ALLOWED_TO_INVITE_USER_WITH_THIS_ROLE",
              message: "You are not allowed to invite a user with this role",
            });
          }
          await hideInaccessibleInvitationProjects(viewer.user.id, invitations);
        }
      }

      if (ctx.path === "/organization/leave") {
        // The successful endpoint returns the removed member. No post-delete
        // query may prevent revocation after membership has already committed.
        const removed = ctx.context.returned as
          | { userId?: string; organizationId?: string }
          | undefined;
        if (
          typeof removed?.userId === "string" &&
          typeof removed.organizationId === "string" &&
          removed.organizationId === ctx.body?.organizationId
        ) {
          await clearMemberProjectAccess(
            removed.organizationId,
            removed.userId,
          ).catch((error) => {
            console.error("Project access cleanup failed:", error);
          });
          await revokeWorkspaceConnections(
            removed.userId,
            removed.organizationId,
            {
              role: ctx.context.session?.user.role ?? null,
            },
          );
        }
      }

      if (ctx.path.startsWith("/sign-up") || ctx.path.startsWith("/sign-in")) {
        const newSession = ctx.context.newSession;
        if (newSession) {
          const workspaceMember = await db
            .select({ workspaceId: schema.workspaceUserTable.workspaceId })
            .from(schema.workspaceUserTable)
            .where(eq(schema.workspaceUserTable.userId, newSession.user.id))
            .limit(1);

          const activeWorkspaceId = workspaceMember[0]?.workspaceId || null;

          if (activeWorkspaceId) {
            await db
              .update(schema.sessionTable)
              .set({ activeOrganizationId: activeWorkspaceId })
              .where(eq(schema.sessionTable.id, newSession.session.id));
          }
        }
      }

      if (
        ctx.path === "/callback/:id" &&
        ctx.params?.id === "custom" &&
        ctx.context.newSession
      ) {
        const profile = takeCustomOAuthProfile();
        if (profile) {
          await refreshManagedProfile(
            ctx.context.newSession.user.id,
            profile,
          ).catch((error) => {
            // Database errors repeat the query parameters, which hold the claims.
            const cause = (error as { cause?: unknown } | null)?.cause ?? error;
            const code = (cause as { code?: unknown } | null)?.code;
            console.error("Managed profile refresh failed:", {
              error: error instanceof Error ? error.name : typeof error,
              code: typeof code === "string" ? code : undefined,
            });
          });
        }
      }
    }),
  },
  advanced: {
    ipAddress: {
      // Set only by the Node transport middleware, never accepted from clients.
      ipAddressHeaders: ["x-kaneo-client-ip"],
      trustedProxies: [],
    },
    defaultCookieAttributes: getDefaultCookieAttributes({
      apiUrl,
      clientUrl,
      cookieDomain: process.env.COOKIE_DOMAIN,
    }),
  },
});
