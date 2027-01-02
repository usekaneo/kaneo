import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type SavedViewNameFormProps = {
  initialName?: string;
  pending: boolean;
  onSubmit: (name: string) => void;
  onCancel: () => void;
};

export function SavedViewNameForm({
  initialName = "",
  pending,
  onSubmit,
  onCancel,
}: SavedViewNameFormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initialName);
  const trimmed = name.trim();

  return (
    <form
      className="flex flex-col gap-2 p-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (trimmed && !pending) onSubmit(trimmed);
      }}
    >
      <Input
        autoFocus
        size="sm"
        maxLength={100}
        value={name}
        aria-label={t("tasks:savedViews.name")}
        placeholder={t("tasks:savedViews.name")}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="flex justify-end gap-1.5">
        <Button type="button" variant="ghost" size="xs" onClick={onCancel}>
          {t("common:actions.cancel")}
        </Button>
        <Button type="submit" size="xs" disabled={!trimmed || pending}>
          {t("tasks:savedViews.save")}
        </Button>
      </div>
    </form>
  );
}
