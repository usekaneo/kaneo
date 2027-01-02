import type { ReactNode } from "react";

function Code({ children }: { children: ReactNode }) {
  return (
    <pre className="whitespace-pre-wrap break-words rounded-xl bg-white/8 p-4 font-mono text-[0.8125rem] leading-relaxed">
      <code>{children}</code>
    </pre>
  );
}

const steps: { title: string; body: string; example: ReactNode }[] = [
  {
    title: "Install it",
    body: "The CLI will pick a compatible release of the npm package and add it to your config.",
    example: (
      <Code>
        <span className="select-none text-white/45">$ </span>kaneo plugin add{" "}
        <span className="text-brand">kaneo-plugin-yours</span>
      </Code>
    ),
  },
  {
    title: "Check and deploy",
    body: "Check the config for errors, then deploy it with the installed packages and restart Kaneo.",
    example: (
      <Code>
        <span className="select-none text-white/45">$ </span>kaneo plugin check
        {"\n"}
        <span className="text-brand">✓</span> kaneo-plugin-yours 0.1.0
      </Code>
    ),
  },
  {
    title: "Turn it on",
    body: "Workspace admins will choose which community plugins to enable. Turning a plugin off will keep its data.",
    example: (
      <div className="flex min-h-[4.6rem] items-center justify-between gap-4 rounded-xl bg-white/8 px-4 text-[0.9375rem]">
        <span className="font-medium">Your plugin</span>
        <span
          aria-hidden="true"
          className="flex h-7 w-12 items-center justify-end rounded-full bg-brand p-1"
        >
          <span className="size-5 rounded-full bg-ink" />
        </span>
      </div>
    ),
  },
];

export function PluginSteps() {
  return (
    <>
      <p className="mb-8 max-w-2xl text-lg text-white/80 leading-relaxed">
        This preview shows how you’ll install a community plugin with the
        self-hosted Kaneo 3 image. These commands won’t work on Kaneo 2.x.
      </p>
      <ol className="grid gap-10 lg:grid-cols-3 lg:gap-8">
        {steps.map(({ title, body, example }, index) => (
          <li className="flex flex-col" key={title}>
            <h3 className="display display-sm">
              <span className="text-brand">{index + 1}.</span> {title}
            </h3>
            <p className="mt-2 mb-5 max-w-sm text-white/70 leading-relaxed">
              {body}
            </p>
            <div className="mt-auto">{example}</div>
          </li>
        ))}
      </ol>
    </>
  );
}
