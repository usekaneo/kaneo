import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";

const LOGO_PATH = "/web-app-manifest-512x512.png";

type AddLogoDialogProps = { settingsUrl: string; onClose: () => void };

/** GitHub only accepts a logo uploaded by the App's owner on its website. */
export function AddLogoDialog({ settingsUrl, onClose }: AddLogoDialogProps) {
  const { t } = useTranslation();

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("settings:adminGithub.addLogo")}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="flex items-center gap-4">
            <img
              src={LOGO_PATH}
              alt=""
              className="size-14 shrink-0 rounded-lg border border-border"
            />
            <p className="text-sm text-muted-foreground">
              {t("settings:adminGithub.addLogoDescription")}
            </p>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button
            variant="outline"
            render={
              <a href={LOGO_PATH} download="kaneo-logo.png">
                {t("settings:adminGithub.downloadLogo")}
              </a>
            }
          />
          <Button
            render={
              <a href={settingsUrl} target="_blank" rel="noopener noreferrer">
                {t("settings:adminGithub.openOnGithub")}
              </a>
            }
          />
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
