import { countOpen, type Ticket } from "../cli/types";

/** Immutable snapshot of what the webview renders. Replaced, never mutated. */
export interface TicgitState {
  readonly tickets: readonly Ticket[];
  readonly roots: readonly string[];
  readonly activeRoot: string | null;
  readonly binaryMissing: boolean;
  readonly error: string;
  readonly loading: boolean;
}

export const initialState: TicgitState = {
  tickets: [],
  roots: [],
  activeRoot: null,
  binaryMissing: false,
  error: "",
  loading: false,
};

export type Action =
  | { type: "rootsChanged"; roots: readonly string[]; activeRoot: string | null }
  | { type: "loadStarted"; roots: readonly string[]; activeRoot: string | null }
  | { type: "loaded"; tickets: readonly Ticket[] }
  | { type: "failed"; error: string; binaryMissing: boolean };

export function reduce(state: TicgitState, action: Action): TicgitState {
  switch (action.type) {
    case "rootsChanged":
      return { ...state, roots: action.roots, activeRoot: action.activeRoot };
    case "loadStarted":
      return { ...state, roots: action.roots, activeRoot: action.activeRoot, loading: true };
    case "loaded":
      return { ...state, tickets: action.tickets, loading: false, error: "", binaryMissing: false };
    case "failed":
      return { ...state, tickets: [], loading: false, error: action.error, binaryMissing: action.binaryMissing };
  }
}

export const openCount = (state: TicgitState): number => countOpen(state.tickets);
