import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { useTranslation } from "react-i18next";
import { Linking, View } from "react-native";

import { Sheet } from "@/components/sheet";
import { Txt } from "@/components/text";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui";

import { isWebUrl } from "../link-url";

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

  // On iOS, presenting the browser while this sheet's modal is dismissing
  // leaves the screen blocked, so it opens over the sheet and the sheet
  // closes once the browser does.
  const open = async () => {
    try {
      await (isWebUrl(href)
        ? WebBrowser.openBrowserAsync(href)
        : Linking.openURL(href));
    } catch {
      toast.show(t("mobile:taskDetail.links.openFailed"), "error");
    }
    onClose();
  };

  const copy = async () => {
    await Clipboard.setStringAsync(href);
    onClose();
    toast.show(t("mobile:taskDetail.screen.linkCopied"), "success");
  };

  return (
    <Sheet visible={visible} onClose={onClose}>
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
          label={t("mobile:editor.openLink")}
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
