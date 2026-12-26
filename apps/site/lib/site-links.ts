export const cloudSignUp = "https://cloud.kaneo.app/auth/sign-up";
export const cloudSignIn = "https://cloud.kaneo.app/auth/sign-in";
export const repository = "https://github.com/usekaneo/kaneo";
export const roadmap =
  "https://cloud.kaneo.app/public-project/vlu4ak2w8rs9rn1r4lirj2u1";
export const discord = "https://discord.com/invite/rU4tSyhXXU";
export const sponsorPage = "https://github.com/sponsors/andrejsshell";

const docsOrigin =
  process.env.NEXT_PUBLIC_KANEO_DOCS_URL ?? "https://kaneo.app/docs";

export function docsHref(path: string) {
  return docsOrigin.replace(/\/$/, "") + path;
}

export const installationGuide = docsHref("/core/installation");
