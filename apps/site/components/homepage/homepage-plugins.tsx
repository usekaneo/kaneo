import { Action } from "@/components/brand/action";
import { KaneoMark } from "@/components/brand/kaneo-mark";
import { pluginLinks } from "@/lib/plugins";
import { PluginExplorer } from "./plugin-explorer";
import { PluginSteps } from "./plugin-steps";

export function HomepagePlugins() {
  return (
    <section
      aria-labelledby="plugins-heading"
      className="mt-20 overflow-hidden bg-ink text-white md:mt-32"
      id="plugins"
    >
      <div className="wrap py-20 md:py-32">
        <div className="grid items-center gap-14 lg:grid-cols-[1.35fr_1fr]">
          <div>
            <h2 className="display display-xl" id="plugins-heading">
              Plugins are coming in Kaneo 3
            </h2>
            <p className="mt-7 max-w-xl text-pretty text-lg text-white/75 leading-relaxed md:text-xl">
              Need estimates on every task or a sign-off step? In Kaneo 3,
              you’ll be able to add them with a plugin on your own server.
              Plugins will extend the interface and the API and store their own
              data. The Gantt chart you use today will ship as a built-in
              plugin.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Action href="/plugins" tone="brand">
                Preview plugins
              </Action>
              <Action href={pluginLinks.writing} tone="outline">
                Read the developer guide
              </Action>
            </div>
          </div>
          <KaneoMark
            className="plug-in mx-auto w-[min(70%,24rem)] lg:mr-12 lg:w-full lg:max-w-[25rem]"
            slot
          />
        </div>

        <div className="mt-20 md:mt-32">
          <PluginExplorer />
        </div>

        <div className="mt-20 border-white/15 border-t pt-14 md:mt-28">
          <PluginSteps />
          <p className="mt-10 max-w-2xl text-[0.9375rem] text-white/60 leading-relaxed">
            Community plugins will have full access to your instance. Only
            install packages you trust.
          </p>
        </div>
      </div>
    </section>
  );
}
