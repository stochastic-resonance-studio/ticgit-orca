import type { Ticket } from "../cli/types";

/** Immutable snapshot of what the webview renders. Replaced, never mutated. */
export interface TicgitState {
  readonly tickets: readonly Ticket[];
  readonly roots: readonly string[];
  readonly activeRoot: string | null;
  /** The built-in Git extension is disabled or unavailable (ADR-0002). */
  readonly gitDisabled: boolean;
  readonly binaryMissing: boolean;
  /** Restricted Mode: the workspace is not trusted, so nothing is loaded. */
  readonly untrusted: boolean;
  readonly error: string;
  readonly loading: boolean;
}

export const initialState: TicgitState = {
  tickets: [],
  roots: [],
  activeRoot: null,
  gitDisabled: false,
  binaryMissing: false,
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
  | { type: "loaded"; tickets: readonly Ticket[] }
  | { type: "failed"; error: string; binaryMissing: boolean };

export function reduce(state: TicgitState, action: Action): TicgitState {
  switch (action.type) {
    case "rootsChanged":
      return { ...state, ...rootFields(action), ...(action.activeRoot === null ? { tickets: [] } : {}) };
    case "loadStarted":
      // Another Root's Tickets must not linger while this one loads.
      return {
        ...state,
        ...rootFields(action),
        tickets: action.activeRoot === state.activeRoot ? state.tickets : [],
        loading: true,
      };
    case "restricted":
      return state.untrusted ? state : { ...state, tickets: [], loading: false, error: "", binaryMissing: false, untrusted: true };
    case "loaded":
      return { ...state, tickets: action.tickets, loading: false, error: "", binaryMissing: false };
    case "failed":
      return { ...state, tickets: [], loading: false, error: action.error, binaryMissing: action.binaryMissing };
  }
}

const rootFields = (a: RootSelection) => ({
  roots: a.roots,
  activeRoot: a.activeRoot,
  gitDisabled: a.gitDisabled,
  untrusted: false,
});
