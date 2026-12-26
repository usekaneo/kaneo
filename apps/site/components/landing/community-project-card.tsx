import { Mail, Server } from "lucide-react";
import { GithubIcon } from "@/components/icons/github-icon";
import type { CommunityProject } from "@/lib/community";

const ICONS = { email: Mail, installer: Server } as const;

export function CommunityProjectCard({
  project,
}: {
  project: CommunityProject;
}) {
  const Icon = ICONS[project.kind];

  return (
    <a
      className="flex h-full flex-col rounded-3xl bg-fog p-7 transition-colors hover:bg-brand hover:text-ink focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-4 md:p-10"
      href={project.href}
      rel="noreferrer"
      target="_blank"
    >
      <Icon aria-hidden="true" className="size-8" strokeWidth={1.75} />
      <p className="mt-10 font-medium text-sm opacity-70">{project.category}</p>
      <h3 className="display display-md mt-2">{project.name}</h3>
      <p className="mt-4 mb-8 text-[1.0625rem] leading-relaxed opacity-75">
        {project.description}
      </p>
      <div className="mt-auto flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
        <GithubIcon className="size-4" />
        <span className="font-mono">{project.repo}</span>
        <span aria-hidden="true">·</span>
        <span>{project.license}</span>
      </div>
    </a>
  );
}
