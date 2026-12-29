import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { SavedAdminEmail } from "@/fetchers/admin/email-settings-types";
import { updateAdminEmailCodeSignIn } from "@/fetchers/admin/update-admin-email-code-sign-in";
import useAdminEmailMutation from "@/hooks/mutations/admin/use-admin-email-mutation";
import { SettingSwitchRow } from "../setting-switch-row";
import { ConfirmDialog } from "../confirm-dialog";

type CodeSignInRowProps = {
  saved: SavedAdminEmail;
  lockedByEnv: boolean;
};

export function CodeSignInRow({ saved, lockedByEnv }: CodeSignInRowProps) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const update = useAdminEmailMutation(updateAdminEmailCodeSignIn);
  const untested = !saved.testedAt && !saved.codeSignInEnabled;

  return (
    <>
      <SettingSwitchRow
        title={t("settings:adminEmail.codeSignIn")}
        description={
          lockedByEnv
            ? t("settings:adminSettings.lockedByEnv", {
                name: "DISABLE_EMAIL_OTP_SIGN_IN / DISABLE_LOGIN_FORM",
              })
            : untested
              ? t("settings:adminEmail.codeSignInNeedsTest")
              : t("settings:adminEmail.codeSignInDescription")
        }
        checked={saved.codeSignInEnabled && !lockedByEnv}
        disabled={lockedByEnv || untested || update.isPending}
        onCheckedChange={(enabled) => {
          if (enabled) setConfirming(true);
          else update.mutate(false);
        }}
      />
      <ConfirmDialog
        open={confirming}
        title={t("settings:adminEmail.confirmTitle")}
        description={t("settings:adminEmail.confirmDescription")}
        action={t("settings:adminEmail.confirmAction")}
        onConfirm={() => update.mutate(true)}
        onOpenChange={setConfirming}
      />
    </>
  );
}
