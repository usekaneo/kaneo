import { useState } from "react";

import { sameImageOwner, type ImageOwner } from "./image-owner";
import { useSession } from "./session";

// Profile edits replace the session, but don't change who owns private pixels.
export function useImageOwner(): ImageOwner | null {
  const session = useSession();
  const [owner, setOwner] = useState<ImageOwner | null>(session);
  if (sameImageOwner(owner, session)) return owner;
  setOwner(session);
  return session;
}
