import { memo, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LogBox, View, type LayoutChangeEvent } from "react-native";

import { loadAssetImage } from "@/lib/load-asset-image";
import { useSession } from "@/lib/session";
import { useColors } from "@/theme";

import { isDescriptionLink } from "./description-link";
import { LinkActionsSheet } from "./link-actions-sheet";
import type { EditorTheme } from "./editor-theme";
import RichEditorDom from "./rich-editor-dom";
import type { RichDescription } from "./use-rich-description";

LogBox.ignoreLogs(["Unable to find the 'DomWebView' view"]);

export const InlineDescription = memo(function InlineDescription({
  description,
  editor,
  onLayout,
}: {
  description: string;
  editor: RichDescription;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const { t } = useTranslation(["mobile"]);
  const c = useColors();
  const session = useSession();
  const [link, setLink] = useState({ href: "", visible: false });
  const openLink = useCallback(async (href: string) => {
    if (isDescriptionLink(href)) setLink({ href, visible: true });
  }, []);
  const loadImage = useCallback(
    async (uri: string) => loadAssetImage(uri, session),
    [session],
  );
  const theme = useMemo<EditorTheme>(
    () => ({
      surface: c.surface,
      ink: c.ink,
      body: c.body,
      ink2: c.ink2,
      muted: c.muted,
      faint: c.faint,
      placeholder: c.placeholder,
      link: c.link,
      hairline: c.hairline,
      fill: c.fill,
      fillStrong: c.fillStrong,
      primary: c.primary,
      onPrimary: c.onPrimary,
      selection: `${c.link}33`,
    }),
    [c],
  );

  return (
    <View onLayout={onLayout} style={{ minHeight: 24 }}>
      <RichEditorDom
        key={JSON.stringify([session?.serverUrl, session?.userId])}
        ref={editor.ref}
        loadImage={loadImage}
        onOpenLink={openLink}
        markdown={description}
        serverUrl={session?.serverUrl ?? ""}
        theme={theme}
        placeholder={t("mobile:taskDetail.screen.addDescription")}
        attachmentLabel={t("mobile:editor.attachment")}
        onChange={editor.onChange}
        onFormatChange={editor.onFormatChange}
        onFocusChange={editor.onFocusChange}
        dom={{
          matchContents: true,
          scrollEnabled: false,
          hideKeyboardAccessoryView: true,
          style: { backgroundColor: c.surface },
        }}
      />
      <LinkActionsSheet
        href={link.href}
        visible={link.visible}
        onClose={() => setLink((current) => ({ ...current, visible: false }))}
      />
    </View>
  );
});
