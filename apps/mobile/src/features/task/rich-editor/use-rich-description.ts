import { useLayoutEffect, useMemo, useState } from "react";

import { createEditorInstance } from "./editor-instance";
import { useDescriptionAutosave } from "./use-description-autosave";

export function useRichDescription(
  taskId: string,
  description: string,
  scope: string,
) {
  const instance = useMemo(() => createEditorInstance(scope), [scope]);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const { change, flush } = useDescriptionAutosave(taskId, description);

  useLayoutEffect(
    () => instance.connect({ change, flush, setFocusedKey }),
    [instance, change, flush],
  );

  return useMemo(
    () => ({ ...instance.editor, focused: focusedKey === instance.editor.key }),
    [instance, focusedKey],
  );
}

export type RichDescription = ReturnType<typeof useRichDescription>;
