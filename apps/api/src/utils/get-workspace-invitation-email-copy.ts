import daDK from "../../../../i18n/da-DK.json";
import deDE from "../../../../i18n/de-DE.json";
import enUS from "../../../../i18n/en-US.json";
import frFR from "../../../../i18n/fr-FR.json";
import jaJP from "../../../../i18n/ja-JP.json";
import ptBR from "../../../../i18n/pt-BR.json";
import viVN from "../../../../i18n/vi-VN.json";
import zhTW from "../../../../i18n/zh-TW.json";

const bundles = {
  da: daDK,
  de: deDE,
  en: enUS,
  fr: frFR,
  ja: jaJP,
  pt: ptBR,
  vi: viVN,
  zhTW: zhTW,
} as const;

function getBundle(locale?: string | null) {
  const normalizedLocale = locale?.toLowerCase().replaceAll("_", "-") ?? "";
  if (normalizedLocale === "zh-tw") return bundles.zhTW;

  const language = normalizedLocale.split("-")[0];
  if (language === "da") return bundles.da;
  if (language === "de") return bundles.de;
  if (language === "fr") return bundles.fr;
  if (language === "ja") return bundles.ja;
  if (language === "pt") return bundles.pt;
  if (language === "vi") return bundles.vi;

  return bundles.en;
}

export function getWorkspaceInvitationEmailCopy(locale?: string | null) {
  return getBundle(locale).invitations.email;
}

export function getInvitationRoleLabel(locale: string | null, role: string) {
  const labels: Record<string, string> = getBundle(locale).team.roles;

  return role
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => (Object.hasOwn(labels, name) ? labels[name] : name))
    .join(", ");
}
