import { Link, Text } from "react-email";
import type { EmailLocale } from "../templates/resolve-locale";
import { colors } from "./tokens";

const fallback = {
  en: "Button not working? Paste this link into your browser:",
  da: "Virker knappen ikke? Indsæt dette link i din browser:",
  de: "Schaltfläche funktioniert nicht? Füge diesen Link in deinen Browser ein:",
  vi: "Nút không hoạt động? Dán liên kết này vào trình duyệt:",
  ja: "ボタンが機能しない場合は、このリンクをブラウザに貼り付けてください：",
  "zh-tw": "按鈕無法使用？請將此連結貼到瀏覽器：",
} as const;

type FallbackLinkProps = {
  locale: EmailLocale;
  href: string;
};

export function FallbackLink({ locale, href }: FallbackLinkProps) {
  return (
    <>
      <Text className="k-muted" style={labelStyle}>
        {fallback[locale]}
      </Text>
      <Text style={linkWrapper}>
        <Link href={href} className="k-link" style={link}>
          {href}
        </Link>
      </Text>
    </>
  );
}

const labelStyle = {
  margin: "16px 0 2px",
  color: colors.mutedForeground,
  fontSize: "12px",
  lineHeight: "18px",
};

const linkWrapper = {
  margin: "0 0 32px",
  fontSize: "12px",
  lineHeight: "18px",
  wordBreak: "break-all" as const,
};

const link = {
  color: colors.foreground,
  fontFamily:
    '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  textDecoration: "underline",
};
