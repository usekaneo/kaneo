import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LogBox, View, type LayoutChangeEvent } from "react-native";

import type { TaskImageViewport } from "@/components/image-viewport";
import { useSession } from "@/lib/session";
import { useColors } from "@/theme";

import { isDescriptionLink } from "./description-link";
import { createEditorImageRequests } from "./editor-image-requests";
import { LinkActionsSheet } from "./link-actions-sheet";
import type { EditorTheme } from "./editor-theme";
import RichEditorDom from "./rich-editor-dom";
import type { RichDescription } from "./use-rich-description";

LogBox.ignoreLogs(["Unable to find the 'DomWebView' view"]);

export const InlineDescription = memo(function InlineDescription({
  description,
  images,
  editor,
  onLayout,
}: {
  description: string;
  images: TaskImageViewport;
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
  const requests = useMemo(
    () => createEditorImageRequests(images.cache),
    [images.cache],
  );
  useEffect(() => () => requests.clear(), [requests]);
  useEffect(
    () =>
      images.observeEditor((top, bottom) =>
        editor.ref.current?.setImageViewport?.(top, bottom),
      ),
    [images, editor.ref],
  );
  // The initial native layout may precede the WebView's ref registration.
  const onImagesReady = useCallback(
    async () => images.updateEditor(true),
    [images],
  );
  const layout = useCallback(
    (event: LayoutChangeEvent) => {
      onLayout?.(event);
      const { y, height } = event.nativeEvent.layout;
      images.editorLayout(y, height);
    },
    [images, onLayout],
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

  if (!session) return null;

  return (
    <View onLayout={layout} style={{ minHeight: 24 }}>
      <RichEditorDom
        key={editor.key}
        ref={editor.ref}
        loadImage={requests.loadImage}
        cancelImages={requests.cancelImages}
        onImagesReady={onImagesReady}
        onOpenLink={openLink}
        markdown={description}
        serverUrl={session.serverUrl}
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
