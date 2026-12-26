type AuthEmailSubjects = {
  magicLinkSubject: string;
  otpSubject: (otp: string) => string;
  passwordResetSubject: string;
};

const subjects = {
  en: (instanceName: string) => ({
    magicLinkSubject: `Login for ${instanceName}`,
    otpSubject: (otp: string) => `${otp} is your ${instanceName} sign-in code`,
    passwordResetSubject: `Reset your ${instanceName} password`,
  }),
  da: (instanceName: string) => ({
    magicLinkSubject: `Login-link til ${instanceName}`,
    otpSubject: (otp: string) => `${otp} er din ${instanceName}-loginkode`,
    passwordResetSubject: `Nulstil din ${instanceName}-adgangskode`,
  }),
  de: (instanceName: string) => ({
    magicLinkSubject: `Anmeldelink für ${instanceName}`,
    otpSubject: (otp: string) => `${otp} ist dein ${instanceName}-Anmeldecode`,
    passwordResetSubject: `${instanceName}-Passwort zurücksetzen`,
  }),
  vi: (instanceName: string) => ({
    magicLinkSubject: `Liên kết đăng nhập ${instanceName}`,
    otpSubject: (otp: string) =>
      `${otp} là mã đăng nhập ${instanceName} của bạn`,
    passwordResetSubject: `Đặt lại mật khẩu ${instanceName}`,
  }),
  ja: (instanceName: string) => ({
    magicLinkSubject: `${instanceName} ログインリンク`,
    otpSubject: (otp: string) => `${instanceName} のサインインコード: ${otp}`,
    passwordResetSubject: `${instanceName} のパスワードをリセット`,
  }),
  "zh-tw": (instanceName: string) => ({
    magicLinkSubject: `${instanceName} 登入連結`,
    otpSubject: (otp: string) => `你的 ${instanceName} 登入驗證碼：${otp}`,
    passwordResetSubject: `重設 ${instanceName} 密碼`,
  }),
} satisfies Record<string, (instanceName: string) => AuthEmailSubjects>;

type SubjectLocale = keyof typeof subjects;

function getSubjectLocale(locale?: string | null): SubjectLocale {
  const normalized = locale?.toLowerCase().replaceAll("_", "-") ?? "";
  if (normalized === "zh-tw") return "zh-tw";
  const language = normalized.split("-")[0] ?? "";
  return Object.hasOwn(subjects, language) ? (language as SubjectLocale) : "en";
}

export function getAuthEmailSubjects(
  locale?: string | null,
  instanceName = "Kaneo",
): AuthEmailSubjects {
  return subjects[getSubjectLocale(locale)](instanceName);
}
