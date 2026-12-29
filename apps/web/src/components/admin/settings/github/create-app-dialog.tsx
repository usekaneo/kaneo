import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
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
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { startAdminGithubAppSetup } from "@/fetchers/admin/start-admin-github-app-setup";
import { toast } from "@/lib/toast";
import { submitManifest } from "./submit-manifest";

type CreateAppDialogProps = { onClose: () => void };

export function CreateAppDialog({ onClose }: CreateAppDialogProps) {
  const { t } = useTranslation();
  const id = useId();
  const [organization, setOrganization] = useState("");
  const [allowOtherAccounts, setAllowOtherAccounts] = useState(false);
  const start = useMutation({
    mutationFn: startAdminGithubAppSetup,
    onSuccess: submitManifest,
    onError: (error) => toast.error(error.message),
  });
  // Stay busy while the browser leaves for GitHub.
  const busy = start.isPending || start.isSuccess;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    start.mutate({
      organization: organization.trim() || null,
      allowOtherAccounts,
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogPopup className="sm:max-w-md">
        <form className="contents" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t("settings:adminGithub.create")}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <div className="space-y-5">
              <p className="text-sm text-muted-foreground">
                {t("settings:adminGithub.createDescription")}
              </p>
              <Field>
                <FieldLabel htmlFor={`${id}-organization`}>
                  {t("settings:adminGithub.organization")}
                </FieldLabel>
                <Input
                  id={`${id}-organization`}
                  value={organization}
                  maxLength={39}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={t("settings:adminGithub.personalAccount")}
                  disabled={busy}
                  onChange={(event) => setOrganization(event.target.value)}
                />
              </Field>
              <label
                htmlFor={`${id}-other`}
                className="flex items-center justify-between gap-4 text-sm font-medium"
              >
                {t("settings:adminGithub.allowOtherAccounts")}
                <Switch
                  id={`${id}-other`}
                  checked={allowOtherAccounts}
                  disabled={busy}
                  onCheckedChange={setAllowOtherAccounts}
                />
              </label>
            </div>
          </DialogPanel>
          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="outline" />}
              disabled={busy}
            >
              {t("common:actions.cancel")}
            </DialogClose>
            <Button type="submit" disabled={busy}>
              {t("settings:adminGithub.continue")}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
