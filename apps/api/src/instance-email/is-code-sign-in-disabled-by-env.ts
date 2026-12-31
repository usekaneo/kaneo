export function isCodeSignInDisabledByEnv() {
  return (
    process.env.DISABLE_EMAIL_OTP_SIGN_IN === "true" ||
    process.env.DISABLE_LOGIN_FORM === "true"
  );
}
