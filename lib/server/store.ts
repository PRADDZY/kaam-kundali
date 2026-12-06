import { fixtureStore } from "./fixture-store";
import { testFixturesEnabled } from "./runtime";
import { liveStore } from "./supabase";
import type { Store } from "./types";

export type { Example, Owner, OwnerStatus, PublicSnapshot } from "./types";

export function store(): Store {
  return testFixturesEnabled() ? fixtureStore : liveStore;
}

export const readPublication: Store["readPublication"] = (slug) =>
  store().readPublication(slug);
export const consumeRateWindow: Store["consumeRateWindow"] = (...args) =>
  store().consumeRateWindow(...args);
