import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SavedAdminEmail } from "@/fetchers/admin/email-settings-types";
import { updateAdminEmailSettings } from "@/fetchers/admin/update-admin-email-settings";
import useAdminEmailMutation from "@/hooks/mutations/admin/use-admin-email-mutation";
import { MailServerFields } from "./mail-server-fields";
import { canKeepPassword, toForm, toValues } from "./mail-server-values";

type MailServerDialogProps = {
  saved: SavedAdminEmail | null;
  onClose: () => void;
};

export function MailServerDialog({ saved, onClose }: MailServerDialogProps) {
  const { t } = useTranslation();
  const [form, setForm] = useState(() => toForm(saved));
  const save = useAdminEmailMutation(updateAdminEmailSettings);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate(toValues(form), { onSuccess: onClose });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
    >
      <DialogPopup className="sm:max-w-md">
        <form className="contents" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t("settings:adminEmail.server")}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <MailServerFields
              form={form}
              keepsPassword={canKeepPassword(form, saved)}
              disabled={save.isPending}
              onChange={(change) => setForm({ ...form, ...change })}
            />
            {saved?.codeSignInEnabled ? (
              <p className="mt-5 text-xs text-muted-foreground">
                {t("settings:adminEmail.saveTurnsOffCodes")}
              </p>
            ) : null}
          </DialogPanel>
          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="outline" />}
              disabled={save.isPending}
            >
              {t("common:actions.cancel")}
            </DialogClose>
            <Button type="submit" disabled={save.isPending}>
              {t("settings:adminSettings.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
