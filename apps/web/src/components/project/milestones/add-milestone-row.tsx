import { Plus } from "lucide-react";
import { type KeyboardEvent, useState } from "react";
import { useTranslation } from "react-i18next";

type AddMilestoneRowProps = {
  onCreate: (title: string) => Promise<boolean>;
};

export function AddMilestoneRow({ onCreate }: AddMilestoneRowProps) {
  const { t } = useTranslation();
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    const created = await onCreate(trimmed);
    setSaving(false);
    if (created) setTitle("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void submit();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setTitle("");
    }
  };

  return (
    <div className="flex h-12 items-center gap-2.5 px-4">
      <Plus aria-hidden="true" className="size-3.5 text-muted-foreground" />
      <input
        value={title}
        readOnly={saving}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={t("settings:projectMilestones.newPlaceholder")}
        aria-label={t("settings:projectMilestones.newPlaceholder")}
        className="h-7.5 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm outline-none placeholder:text-muted-foreground/72 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24 dark:bg-input/32"
      />
    </div>
  );
}
