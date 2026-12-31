import type { Project, WorkspaceMember } from "@/lib/api/types";
import { PRIORITIES } from "@/lib/style";
import { Avatar, EmptyAvatar } from "./avatar";
import { PriorityIcon, ProjectIcon } from "./icons";
import type { Option } from "./sheet";

export function projectOption(project: Project): Option<string> {
  return {
    value: project.id,
    label: project.name,
    hint: project.slug.toUpperCase(),
    leading: <ProjectIcon name={project.icon} />,
  };
}

export function priorityOptions(): Option<string>[] {
  return PRIORITIES.map(({ value, label }) => ({
    value,
    label,
    leading: <PriorityIcon priority={value} size={16} />,
  }));
}

export function assigneeOptions(
  members: WorkspaceMember[],
  currentUserId: string,
  unassigned: string,
  you: (name: string) => string,
): Option<string | null>[] {
  return [
    { value: null, label: unassigned, leading: <EmptyAvatar size={28} /> },
    ...members.map(({ id, name, email, image }) => ({
      value: id,
      label: id === currentUserId ? you(name) : name,
      hint: email,
      leading: <Avatar name={name} image={image} size={28} />,
    })),
  ];
}
