import { Effect } from "effect";
import type { ConfigStoreShape } from "./config-store.js";
import { storedProfile } from "./format.js";

export const forgetToken = Effect.fnUntraced(function* (
  store: ConfigStoreShape,
  name: string,
  token: string,
) {
  const config = yield* store.load;
  const profile = storedProfile(config, name);
  if (profile?.token !== token) return;
  const { token: _token, ...signedOut } = profile;
  yield* store.save({
    ...config,
    profiles: { ...config.profiles, [name]: signedOut },
  });
});
