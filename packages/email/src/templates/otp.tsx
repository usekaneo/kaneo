import { EmailButton } from "../components/email-button";
import { EmailFooter } from "../components/email-footer";
import { EmailIntro } from "../components/email-intro";
import { EmailNote } from "../components/email-note";
import { EmailShell } from "../components/email-shell";
import { FallbackLink } from "../components/fallback-link";
import { footerLinks } from "../components/footer-links";
import { OtpCode } from "../components/otp-code";
import {
  type RequestContext,
  RequestDetails,
} from "../components/request-details";
import { signInReason } from "../components/security-reasons";
import { OTP_EXPIRY_SECONDS } from "../otp-expiry";
import { emailHtmlLang, resolveEmailLocale } from "./resolve-locale";

export type OtpEmailProps = RequestContext & {
  otp: string;
  signInLink?: string;
  locale?: string | null;
};

const minutes = OTP_EXPIRY_SECONDS / 60;

const messages = {
  en: {
    preview: `Enter it on the sign-in page to continue. It expires in ${minutes} minutes.`,
    title: "Sign in to Kaneo",
    subtitle:
      "Enter this code on the sign-in page to finish signing in. It works once.",
    codeLabel: "Verification code",
    cta: "Sign in to Kaneo",
    expiry: `This code expires in ${minutes} minutes.`,
    ignoreTitle: "Didn't try to sign in?",
    ignore:
      "You can ignore this email. Nobody can get into your account without this code. Kaneo will never ask you to share it.",
    footer: "Kaneo security email",
  },
  da: {
    preview: `Indtast den på login-siden for at fortsætte. Den udløber om ${minutes} minutter.`,
    title: "Log ind på Kaneo",
    subtitle:
      "Indtast denne kode på login-siden for at fuldføre dit login. Den virker én gang.",
    codeLabel: "Bekræftelseskode",
    cta: "Log ind på Kaneo",
    expiry: `Koden udløber om ${minutes} minutter.`,
    ignoreTitle: "Prøvede du ikke at logge ind?",
    ignore:
      "Du kan ignorere denne e-mail. Ingen kan komme ind på din konto uden denne kode. Kaneo vil aldrig bede dig om at dele den.",
    footer: "Sikkerhedsmail fra Kaneo",
  },
  de: {
    preview: `Gib ihn auf der Anmeldeseite ein, um fortzufahren. Er läuft in ${minutes} Minuten ab.`,
    title: "Bei Kaneo anmelden",
    subtitle:
      "Gib diesen Code auf der Anmeldeseite ein, um die Anmeldung abzuschließen. Er funktioniert nur einmal.",
    codeLabel: "Bestätigungscode",
    cta: "Bei Kaneo anmelden",
    expiry: `Dieser Code läuft in ${minutes} Minuten ab.`,
    ignoreTitle: "Du wolltest dich nicht anmelden?",
    ignore:
      "Dann kannst du diese E-Mail ignorieren. Ohne diesen Code kommt niemand in dein Konto. Kaneo wird dich nie bitten, ihn weiterzugeben.",
    footer: "Kaneo Sicherheits-E-Mail",
  },
  vi: {
    preview: `Nhập mã này trên trang đăng nhập để tiếp tục. Mã hết hạn sau ${minutes} phút.`,
    title: "Đăng nhập vào Kaneo",
    subtitle:
      "Nhập mã này trên trang đăng nhập để hoàn tất đăng nhập. Mã chỉ dùng được một lần.",
    codeLabel: "Mã xác minh",
    cta: "Đăng nhập vào Kaneo",
    expiry: `Mã này sẽ hết hạn sau ${minutes} phút.`,
    ignoreTitle: "Bạn không định đăng nhập?",
    ignore:
      "Bạn có thể bỏ qua email này. Không ai có thể vào tài khoản của bạn nếu không có mã này. Kaneo sẽ không bao giờ yêu cầu bạn chia sẻ mã.",
    footer: "Email bảo mật Kaneo",
  },
  ja: {
    preview: `サインインページで入力して続行してください。有効期限は${minutes}分です。`,
    title: "Kaneo にサインイン",
    subtitle:
      "サインインページでこのコードを入力して、サインインを完了してください。コードは1回のみ有効です。",
    codeLabel: "確認コード",
    cta: "Kaneo にサインイン",
    expiry: `このコードの有効期限は${minutes}分です。`,
    ignoreTitle: "サインインしようとしていませんか？",
    ignore:
      "このメールは無視してかまいません。このコードがなければ、誰もあなたのアカウントにアクセスできません。Kaneo がコードの共有を求めることはありません。",
    footer: "Kaneo セキュリティメール",
  },
  "zh-tw": {
    preview: `在登入頁面輸入以繼續。驗證碼將在 ${minutes} 分鐘後失效。`,
    title: "登入 Kaneo",
    subtitle: "在登入頁面輸入此驗證碼以完成登入。驗證碼只能使用一次。",
    codeLabel: "驗證碼",
    cta: "登入 Kaneo",
    expiry: `此驗證碼將在 ${minutes} 分鐘後失效。`,
    ignoreTitle: "沒有嘗試登入？",
    ignore:
      "你可以忽略這封郵件。沒有這組驗證碼，任何人都無法進入你的帳號。Kaneo 絕不會要求你分享驗證碼。",
    footer: "Kaneo 安全性通知",
  },
} as const;

const OtpEmail = ({
  otp,
  signInLink,
  locale,
  email,
  instance,
  requestedAt,
  device,
}: OtpEmailProps) => {
  const emailLocale = resolveEmailLocale(locale);
  const copy = messages[emailLocale];

  return (
    <EmailShell
      title={copy.title}
      preview={copy.preview}
      lang={emailHtmlLang(emailLocale)}
    >
      <EmailIntro title={copy.title} subtitle={copy.subtitle} />
      <OtpCode code={otp} label={copy.codeLabel} hint={copy.expiry} />
      {signInLink ? (
        <>
          <EmailButton href={signInLink} icon="log-in-light">
            {copy.cta}
          </EmailButton>
          <FallbackLink locale={emailLocale} href={signInLink} />
        </>
      ) : null}
      <RequestDetails
        locale={emailLocale}
        email={email}
        instance={instance}
        requestedAt={requestedAt}
        device={device}
      />
      <EmailNote title={copy.ignoreTitle}>{copy.ignore}</EmailNote>
      <EmailFooter
        title={copy.footer}
        reason={email ? signInReason[emailLocale](email, instance) : undefined}
        links={footerLinks(emailLocale)}
      />
    </EmailShell>
  );
};

OtpEmail.PreviewProps = {
  otp: "482913",
  signInLink: "https://cloud.kaneo.app/api/auth/otp-link/verify?token=example",
  locale: "en-US",
  email: "maya@example.com",
  instance: "cloud.kaneo.app",
  requestedAt: "2026-10-11T14:12:00.000Z",
  device: { browser: "Safari", os: "iPhone" },
} as OtpEmailProps;

export default OtpEmail;
