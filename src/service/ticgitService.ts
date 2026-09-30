import type { CommandRunner } from "../cli/commandRunner";
import { TicgitClient } from "../cli/ticgitClient";
import { TicgitException } from "../cli/ticgitException";
import type { Ticket } from "../cli/types";
import { initialState, reduce, type Action, type TicgitState } from "./state";

export interface ServiceDeps {
  runner: CommandRunner;
  /** Resolved on every load; null when `ti` cannot be found. */
  binary: () => string | null;
  /** False in Restricted Mode: nothing may be spawned. */
  trusted: () => boolean;
  /** Whether the Git extension is enabled; Roots are only meaningful when it is. */
  gitEnabled: () => boolean;
  /** The Roots Git currently reports, in order. */
  roots: () => readonly string[];
}

/** Owns the state object: swaps it on change and publishes to listeners. */
export class TicgitService {
  private current: TicgitState = initialState;
  private readonly listeners = new Set<() => void>();
  private inflight: Promise<void> = Promise.resolve();
  private selected: string | null = null;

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

  /**
   * Fetches one Ticket fresh from `ti show` in the active Root. Resolves null
   * when nothing may run (untrusted, no Root, `ti` missing) or `ti` fails.
   */
  async show(id: string): Promise<Ticket | null> {
    if (!this.deps.trusted()) return null;
    const root = this.resolveRoots().activeRoot;
    const binary = this.deps.binary();
    if (root === null || binary === null) return null;
    try {
      return await new TicgitClient(this.deps.runner, () => binary, root).show(id);
    } catch {
      return null;
    }
  }

  /** Switches the active Root to one Git reports, then reloads; unknown paths are ignored. */
  setRoot(root: string): Promise<void> {
    if (!this.deps.gitEnabled() || !this.deps.roots().includes(root)) return this.inflight;
    this.selected = root;
    return this.refresh();
  }

  /**
   * Git opened or closed a repository, or was enabled or disabled. Reloads only
   * when the active Root changed; otherwise just republishes the Root list.
   */
  rootsChanged(): Promise<void> {
    this.inflight = this.inflight.then(() => {
      if (!this.deps.trusted()) return this.load();
      const { roots, activeRoot, gitDisabled } = this.resolveRoots();
      if (activeRoot !== this.current.activeRoot || gitDisabled !== this.current.gitDisabled) return this.load();
      this.dispatch({ type: "rootsChanged", roots, activeRoot, gitDisabled });
    });
    return this.inflight;
  }

  /** Active Root is the selected one while Git still reports it, else the first. */
  private resolveRoots(): { roots: readonly string[]; activeRoot: string | null; gitDisabled: boolean } {
    if (!this.deps.gitEnabled()) return { roots: [], activeRoot: null, gitDisabled: true };
    const roots = this.deps.roots();
    const activeRoot = this.selected !== null && roots.includes(this.selected) ? this.selected : (roots[0] ?? null);
    this.selected = activeRoot;
    return { roots, activeRoot, gitDisabled: false };
  }

  private async load(): Promise<void> {
    if (!this.deps.trusted()) {
      this.dispatch({ type: "restricted" });
      return;
    }
    const { roots, activeRoot: root, gitDisabled } = this.resolveRoots();
    if (root === null) {
      this.dispatch({ type: "rootsChanged", roots, activeRoot: null, gitDisabled });
      return;
    }

    const binary = this.deps.binary();
    if (binary === null) {
      this.dispatch({ type: "loadStarted", roots, activeRoot: root, gitDisabled });
      this.dispatch({ type: "failed", error: "", binaryMissing: true });
      return;
    }

    this.dispatch({ type: "loadStarted", roots, activeRoot: root, gitDisabled });
    try {
      const tickets = await new TicgitClient(this.deps.runner, () => binary, root).list();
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
