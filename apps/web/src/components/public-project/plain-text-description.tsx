import { useTranslation } from "react-i18next";

export function PlainTextDescription({ value }: { value?: string }) {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t("activity:comment.editor.ariaCommentContent")}
      className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere"
    >
      {value}
    </section>
  );
}
