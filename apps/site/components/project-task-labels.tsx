import { Badge } from "@/components/ui/badge";
import type Task from "@/types/task";

type PublicTaskLabelsProps = {
  labels: Task["labels"];
};

export function PublicTaskLabels({ labels }: PublicTaskLabelsProps) {
  if (labels.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1">
      {labels.map((label) => (
        <Badge
          key={label.id}
          variant="outline"
          className="px-2 py-0.5 text-[10px] flex items-center"
        >
          <span
            className="inline-block w-1.5 h-1.5 mr-1 rounded-full"
            style={{ backgroundColor: label.color }}
          />
          <span className="max-w-20 truncate">{label.name}</span>
        </Badge>
      ))}
    </div>
  );
}
