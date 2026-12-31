import { useState } from "react";
import { useTranslation } from "react-i18next";

type AttachmentVideoProps = {
  url: string;
  filename: string;
  mimeType: string;
};

export function AttachmentVideo({
  url,
  filename,
  mimeType,
}: AttachmentVideoProps) {
  const { t } = useTranslation();
  const [canPlay, setCanPlay] = useState(
    () => document.createElement("video").canPlayType(mimeType) !== "",
  );

  if (!canPlay) {
    return (
      <span className="kaneo-attachment-video-error" role="status">
        {t("tasks:detail.editor.videoNotSupported")}
      </span>
    );
  }

  return (
    // oxlint-disable-next-line jsx-a11y/media-has-caption -- Uploads have no caption track.
    <video
      className="kaneo-attachment-video"
      src={url}
      aria-label={filename}
      controls
      playsInline
      preload="none"
      onError={() => setCanPlay(false)}
    />
  );
}
