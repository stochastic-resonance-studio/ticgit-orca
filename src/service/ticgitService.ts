import type { CommandRunner } from "../cli/commandRunner";
import { TicgitClient } from "../cli/ticgitClient";
import { TicgitException } from "../cli/ticgitException";
import { initialState, reduce, type Action, type TicgitState } from "./state";

export interface ServiceDeps {
  runner: CommandRunner;
  /** Resolved lazily on every `ti` call. */
  binary: () => string;
  /** The single Root to operate on, or undefined when there is none. */
  root: () => string | undefined;
}

/** Owns the state object: swaps it on change and publishes to listeners. */
export class TicgitService {
  private current: TicgitState = initialState;
  private readonly listeners = new Set<() => void>();
  private inflight: Promise<void> = Promise.resolve();

  constructor(private readonly deps: ServiceDeps) {}

  get state(): TicgitState {
    return this.current;
  }

  onDidChange(listener: () => void): { dispose(): void } {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  }

  /** Resolves when the refresh (and any queued before it) has finished. */
  refresh(): Promise<void> {
    this.inflight = this.inflight.then(() => this.load());
    return this.inflight;
  }

  private async load(): Promise<void> {
    const root = this.deps.root();
    if (!root) {
      this.dispatch({ type: "rootsChanged", roots: [], activeRoot: null });
      return;
    }

    this.dispatch({ type: "loadStarted", roots: [root], activeRoot: root });
    try {
      const tickets = await new TicgitClient(this.deps.runner, this.deps.binary, root).list();
      this.dispatch({ type: "loaded", tickets });
    } catch (e) {
      this.dispatch({ type: "failed", error: errorText(e), binaryMissing: isSpawnMissing(e) });
    }
  }

  private dispatch(action: Action): void {
    const next = reduce(this.current, action);
    if (next === this.current) return;
    this.current = next;
    this.listeners.forEach((l) => l());
  }
}

const isSpawnMissing = (e: unknown): boolean => (e as { code?: unknown })?.code === "ENOENT";

function errorText(e: unknown): string {
  if (e instanceof TicgitException) return e.message;
  return e instanceof Error ? e.message : String(e);
}
