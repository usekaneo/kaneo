import { Action } from "@/components/brand/action";
import { KaneoMark } from "@/components/brand/kaneo-mark";
import { pluginLinks } from "@/lib/plugins";

export function PluginCatalogEmpty() {
  return (
    <div className="flex items-center justify-between gap-12 overflow-hidden rounded-3xl bg-fog p-7 sm:p-12">
      <div>
        <h3 className="display display-md">No community plugins yet</h3>
        <p className="mt-3 max-w-xl text-lg text-muted-foreground leading-relaxed">
          If you want to write one, start from the task progress example in the
          plugin guide. Publish it to npm, then open a pull request that adds it
          to this list.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Action href={pluginLinks.writing}>Write a plugin</Action>
          <Action href={pluginLinks.getListed} tone="outline">
            How to get listed
          </Action>
        </div>
      </div>
      <KaneoMark className="mr-10 size-52 shrink-0 max-lg:hidden" slot />
    </div>
  );
}
