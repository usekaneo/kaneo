import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Sheet } from "@/components/sheet";
import { Txt } from "@/components/text";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui";
import { instanceAssetUrl } from "@/lib/instance-asset";
import { useAction } from "@/lib/query";
import { useSession } from "@/lib/session";
import { shareAttachment } from "@/lib/share-attachment";

export function LinkActionsSheet({
  href,
  visible,
  onClose,
}: {
  href: string;
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation(["mobile"]);
  const toast = useToast();
  const session = useSession();
  const attachment = session && instanceAssetUrl(href, session.serverUrl);
  const { run, busy } = useAction();
  const pendingShare = useRef<(() => void) | null>(null);

  // On iOS, presenting the browser while this sheet's modal is dismissing
  // leaves the screen blocked, so it opens over the sheet and the sheet
  // closes once the browser does.
  const open = async () => {
    if (session && attachment) {
      if (!visible || pendingShare.current) return;
      pendingShare.current = () =>
        void run(() => shareAttachment(attachment, session), {
          refresh: false,
        });
      onClose();
      return;
    }
    try {
      await WebBrowser.openBrowserAsync(href);
    } catch {
      toast.show(t("mobile:signIn.device.openFailed"), "error");
    }
    onClose();
  };

  const copy = async () => {
    const copied = await Clipboard.setStringAsync(href).catch(() => false);
    if (copied) toast.show(t("mobile:taskDetail.screen.linkCopied"), "success");
    else toast.show(t("mobile:common.somethingWrong"), "error");
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      onClosed={() => {
        const share = pendingShare.current;
        pendingShare.current = null;
        share?.();
      }}
    >
      <View
        style={{
          paddingHorizontal: 20,
          paddingTop: 8,
          paddingBottom: 12,
          gap: 12,
        }}
      >
        <Txt variant="h3" numberOfLines={3}>
          {href}
        </Txt>
        <Button
          label={
            attachment
              ? t("mobile:taskDetail.menu.share")
              : t("mobile:signIn.device.openBrowser")
          }
          loading={busy}
          onPress={() => void open()}
        />
        <Button
          label={t("mobile:taskDetail.screen.copyLink")}
          kind="secondary"
          onPress={() => void copy()}
        />
      </View>
    </Sheet>
  );
}
