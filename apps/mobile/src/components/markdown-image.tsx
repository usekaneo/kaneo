import { Image } from "expo-image";
import { useContext, useEffect, useRef, useState } from "react";
import { View, type ViewInstance } from "react-native";

import { instanceAssetUrl } from "@/lib/instance-asset";
import { loadAssetImage } from "@/lib/load-asset-image";
import type { ImageOwner } from "@/lib/image-owner";
import { useImageOwner } from "@/lib/use-image-owner";
import { radius, useColors } from "@/theme";

import { ImageViewport } from "./image-viewport";

export function MarkdownImage({ uri, alt }: { uri: string; alt: string }) {
  const c = useColors();
  const owner = useImageOwner();
  const asset = owner && instanceAssetUrl(uri, owner.serverUrl);
  const viewport = useContext(ImageViewport);
  const frame = useRef<ViewInstance>(null);
  const [visible, setVisible] = useState(!viewport);
  const [loaded, setLoaded] = useState<{
    uri: string;
    owner: ImageOwner;
    scope?: string;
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
    // Retire the rendered copy on a scope change. The bounded task cache
    // keeps recent data when the same image scrolls back into view.
    setLoaded(null);
    if (!asset || !owner || !visible) return;
    const controller = new AbortController();
    const request = viewport
      ? viewport.cache.load(asset, controller.signal)
      : loadAssetImage(asset, owner, controller.signal);
    void request.then((data) => {
      if (data && !controller.signal.aborted)
        setLoaded({ uri, owner, scope: viewport?.cache.key, data });
    });
    return () => controller.abort();
  }, [asset, owner, uri, viewport, visible]);

  const data =
    visible &&
    loaded?.owner === owner &&
    loaded.uri === uri &&
    loaded.scope === viewport?.cache.key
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
        source={!owner && viewport ? null : asset ? data : uri}
        cachePolicy={asset ? "none" : "disk"}
        recyclingKey={
          asset
            ? JSON.stringify([asset, viewport?.cache.key ?? owner?.userId])
            : uri
        }
        style={{ flex: 1 }}
        contentFit="contain"
        accessibilityLabel={alt}
      />
    </View>
  );
}
