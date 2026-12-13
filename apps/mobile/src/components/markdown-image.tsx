import { Image } from "expo-image";
import { useContext, useEffect, useRef, useState } from "react";
import { View, type ViewInstance } from "react-native";

import { instanceAssetUrl } from "@/lib/instance-asset";
import { loadAssetImage } from "@/lib/load-asset-image";
import { useSession, type Session } from "@/lib/session";
import { radius, useColors } from "@/theme";

import { ImageViewport } from "./image-viewport";

export function MarkdownImage({ uri, alt }: { uri: string; alt: string }) {
  const c = useColors();
  const session = useSession();
  const asset = session && instanceAssetUrl(uri, session.serverUrl);
  const viewport = useContext(ImageViewport);
  const frame = useRef<ViewInstance>(null);
  const [visible, setVisible] = useState(!viewport);
  const [loaded, setLoaded] = useState<{
    uri: string;
    session: Session;
    data: string;
  } | null>(null);

  useEffect(() => {
    if (!viewport || !asset) return;
    let stop: (() => void) | undefined;
    let revision = 0;
    const measure = () => {
      const current = ++revision;
      if (!viewport.root.current) return;
      frame.current?.measureLayout(
        viewport.root.current,
        (_x, y, _width, height) => {
          if (revision !== current) return;
          stop?.();
          stop = viewport.observe(y, height, setVisible);
        },
      );
    };
    measure();
    const unsubscribe = viewport.onResize(measure);
    return () => {
      revision++;
      unsubscribe();
      stop?.();
    };
  }, [asset, viewport]);

  useEffect(() => {
    if (!asset || !session || !visible) {
      setLoaded(null);
      return;
    }
    const controller = new AbortController();
    void loadAssetImage(asset, session, controller.signal).then((data) => {
      if (data && !controller.signal.aborted) setLoaded({ uri, session, data });
    });
    return () => controller.abort();
  }, [asset, session, uri, visible]);

  const data =
    visible && loaded?.session === session && loaded.uri === uri
      ? loaded.data
      : null;

  return (
    <View
      ref={frame}
      collapsable={false}
      style={{
        width: "100%",
        aspectRatio: 16 / 10,
        borderRadius: radius.md,
        marginVertical: 6,
        backgroundColor: c.fill,
        overflow: "hidden",
      }}
    >
      <Image
        source={asset ? data : uri}
        cachePolicy={asset ? "none" : "disk"}
        recyclingKey={asset ? JSON.stringify([asset, session?.userId]) : uri}
        style={{ flex: 1 }}
        contentFit="contain"
        accessibilityLabel={alt}
      />
    </View>
  );
}
