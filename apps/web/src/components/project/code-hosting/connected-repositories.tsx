import { PlusIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type ConnectedRepository,
  ConnectedRepositoryRow,
} from "@/components/project/code-hosting/connected-repository-row";
import { Button } from "@/components/ui/button";

type ConnectedRepositoriesProps = {
  repositories: ConnectedRepository[];
  canAdd?: boolean;
  renderSetup: (onConnected: () => void) => ReactNode;
};

export function ConnectedRepositories({
  repositories,
  canAdd = true,
  renderSetup,
}: ConnectedRepositoriesProps) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  // A repository that was just added still needs its webhook set up, so its row
  // starts expanded while the ones known before it start collapsed.
  const listIds = () => new Set(repositories.map(({ id }) => id));
  const [knownIds, setKnownIds] = useState(listIds);
  const closeSetup = () => setAdding(false);

  if (repositories.length === 0) return renderSetup(closeSetup);

  return (
    <div className="flex flex-col divide-y divide-border">
      {repositories.length === 1
        ? repositories[0]?.panel
        : repositories.map((repository) => (
            <ConnectedRepositoryRow
              key={repository.id}
              repository={repository}
              defaultOpen={!knownIds.has(repository.id)}
            />
          ))}
      {canAdd && adding ? (
        <section aria-label={t("settings:codeHosting.addRepository")}>
          <div className="flex items-center justify-between gap-4 px-4 pt-4">
            <p className="text-sm font-medium">
              {t("settings:codeHosting.addRepository")}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={closeSetup}
            >
              {t("common:actions.cancel")}
            </Button>
          </div>
          {renderSetup(closeSetup)}
        </section>
      ) : canAdd ? (
        <div className="px-4 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setKnownIds(listIds());
              setAdding(true);
            }}
          >
            <PlusIcon aria-hidden="true" />
            {t("settings:codeHosting.addRepository")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
