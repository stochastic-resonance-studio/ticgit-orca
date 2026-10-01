import type { SavedView } from "../cli/savedViews";
import type { Ticket } from "../cli/types";

/** Immutable snapshot of what the webview renders. Replaced, never mutated. */
export interface TicgitState {
  readonly tickets: readonly Ticket[];
  readonly savedViews: readonly SavedView[];
  /** `git config user.email` of the active Root, for the Me filter; "" when unknown. */
  readonly currentUser: string;
  /** A git-meta remote is set up in the active Root (`ti init`); Sync and Push need it. */
  readonly metaRemoteConfigured: boolean;
  /** The `gh` CLI runs; GitHub import needs it. */
  readonly ghAvailable: boolean;
  readonly roots: readonly string[];
  readonly activeRoot: string | null;
  /** The built-in Git extension is disabled or unavailable (ADR-0002). */
  readonly gitDisabled: boolean;
  readonly binaryMissing: boolean;
  /** The active Root holds `ti`'s metadata store; false shows the Initialize empty state. */
  readonly initialized: boolean;
  /** Restricted Mode: the workspace is not trusted, so nothing is loaded. */
  readonly untrusted: boolean;
  readonly error: string;
  readonly loading: boolean;
}

export const initialState: TicgitState = {
  tickets: [],
  savedViews: [],
  currentUser: "",
  metaRemoteConfigured: true,
  ghAvailable: true,
  roots: [],
  activeRoot: null,
  gitDisabled: false,
  binaryMissing: false,
  initialized: true,
  untrusted: false,
  error: "",
  loading: false,
};

interface RootSelection {
  roots: readonly string[];
  activeRoot: string | null;
  gitDisabled: boolean;
}

export type Action =
  | ({ type: "rootsChanged" } & RootSelection)
  | ({ type: "loadStarted" } & RootSelection)
  | { type: "restricted" }
  | { type: "loaded"; tickets: readonly Ticket[]; savedViews: readonly SavedView[]; currentUser: string; metaRemoteConfigured: boolean; ghAvailable: boolean }
  | { type: "uninitialized" }
  | { type: "failed"; error: string; binaryMissing: boolean };

export function reduce(state: TicgitState, action: Action): TicgitState {
  switch (action.type) {
    case "rootsChanged":
      return { ...state, ...rootFields(action), ...(action.activeRoot === null ? clearedRoot : {}) };
    case "loadStarted":
      // Another Root's Tickets must not linger while this one loads.
      return {
        ...state,
        ...rootFields(action),
        ...(action.activeRoot === state.activeRoot ? {} : clearedRoot),
        loading: true,
      };
    case "restricted":
      return state.untrusted ? state : { ...state, ...clearedRoot, loading: false, error: "", binaryMissing: false, untrusted: true };
    case "loaded":
      return { ...state, tickets: action.tickets, savedViews: action.savedViews, currentUser: action.currentUser, metaRemoteConfigured: action.metaRemoteConfigured, ghAvailable: action.ghAvailable, loading: false, error: "", binaryMissing: false, initialized: true };
    case "uninitialized":
      return { ...state, tickets: [], savedViews: [], loading: false, error: "", binaryMissing: false, initialized: false };
    case "failed":
      return { ...state, tickets: [], savedViews: [], loading: false, error: action.error, binaryMissing: action.binaryMissing };
  }
}

/** What belongs to one Root alone and must not linger when another loads. */
const clearedRoot = { tickets: [], savedViews: [], currentUser: "", metaRemoteConfigured: true, initialized: true };

const rootFields = (a: RootSelection) => ({
  roots: a.roots,
  activeRoot: a.activeRoot,
  gitDisabled: a.gitDisabled,
  untrusted: false,
});
