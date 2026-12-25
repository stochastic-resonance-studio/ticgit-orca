import type { CommandRunner } from "../cli/commandRunner";
import { checkAllowed, MARKER_FILE, ManagedRefusal, type MarkerReading } from "../cli/managedMarker";
import { TicgitClient } from "../cli/ticgitClient";
import { TicgitException } from "../cli/ticgitException";
import type { Ticket } from "../cli/types";
import { messageText, successText, syncErrorText, writeErrorText, type Message, type OperationLabel, type Outcome } from "./messages";
import type { NotificationAction, NotificationLevel, Notifications } from "./notifications";
import { initialState, reduce, type Action, type TicgitState } from "./state";

export type RunResult<T> = { ok: true; value: T } | { ok: false; error: string };


export interface ServiceDeps {
  runner: CommandRunner;
  /** Resolved on every load; null when `ti` cannot be found. */
  binary: () => Promise<string | null>;
  /** False in Restricted Mode: nothing may be spawned. */
  trusted: () => boolean;
  /** Whether the Git extension is enabled; Roots are only meaningful when it is. */
  gitEnabled: () => boolean;
  /** The Roots Git currently reports, in order. */
  roots: () => readonly string[];
  initialized: (root: string) => Promise<boolean>;
  /** The Root's marker, read again for every operation, so a change counts at once. */
  marker: (root: string) => Promise<MarkerReading>;
  notifications: Notifications;
  /** Reveal a setting (by id) in the Settings UI. */
  openSetting: (id: string) => void;
}

/** Owns the state object: swaps it on change and publishes to listeners. */
export class TicgitService {
  private current: TicgitState = initialState;
  private readonly listeners = new Set<() => void>();
  private inflight: Promise<void> = Promise.resolve();
  private selected: string | null = null;
  /** `git config user.email` per Root, probed once (it rarely changes mid-session). */
  private readonly userEmails = new Map<string, string>();
  /**
   * Roots known to have a meta remote. Only a positive answer is kept: while there is none the probe
   * repeats on every load, so a `ti init` run in a terminal enables Sync at the next refresh.
   */
  private readonly metaRemoteRoots = new Set<string>();
  /** The marker problem last reported per Root, so a reload does not repeat it. */
  private readonly markerProblems = new Map<string, string>();
  /** Whether `gh` runs; probed once per session (not Root-specific, and it rarely changes). */
  private ghAvailable: boolean | undefined;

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
    const target = await this.target();
    if (target.kind !== "ready") return null;
    try {
      return await target.client.show(id);
    } catch {
      return null;
    }
  }

  /**
   * Runs an operation against the active Root without queuing behind inflight or reloading: the
   * path for read-mostly panel calls (history, stats, users, writeups, reviews) that answer the page
   * directly. First needed by history (ticket `6c4b6d`).
   */
  async run<T>(op: (client: TicgitClient) => Promise<T>): Promise<RunResult<T>> {
    const target = await this.target();
    if (target.kind === "restricted") return { ok: false, error: "The workspace is not trusted." };
    if (target.kind === "noRoot") return { ok: false, error: "No repository is open." };
    if (target.kind === "noBinary") return { ok: false, error: "`ti` was not found." };
    try {
      const value = await op(target.client);
      return { ok: true, value };
    } catch (e) {
      if (isSpawnMissing(e)) return { ok: false, error: "`ti` was not found." };
      const error = e instanceof Error ? e.message : String(e);
      return { ok: false, error };
    }
  }


  /**
   * Runs `ti next` against the active Root, returning the picked ticket or null when none is eligible.
   * If a ticket is picked, reloads so the view reflects the checkout.
   * If none is eligible, shows info notification "TicGit: No ticket to work on next." without reloading.
   * On failure, reports error/warning and reloads.
   */
  next(): Promise<Ticket | null> {
    let result: Ticket | null = null;
    this.inflight = this.inflight.then(async () => {
      const target = await this.target();
      if (target.kind === "restricted" || target.kind === "noRoot") return;
      if (target.kind === "noBinary") {
        this.report("warning", missingBinary, [this.settingsAction()]);
        return;
      }
      try {
        result = await target.client.next();
      } catch (e) {
        this.reportFailure(e, undefined);
        await this.load();
        return;
      }
      if (result) {
        await this.load();
      } else {
        this.deps.notifications.show({ level: "info", message: "TicGit: No ticket to work on next.", actions: [] });
      }
    });
    return this.inflight.then(() => result);
  }

  /**
   * Runs one write against the active Root, reports the outcome natively, then
   * reloads so the view always shows what `ti` says (on success, on failure and
   * after a partly applied batch). Queued behind any load or write in flight.
   * `label` names the operation for its success message; an op may return an Outcome to refine it
   * (ticket `0352e0`).
   */
  mutate(label: OperationLabel | undefined, op: (client: TicgitClient) => Promise<void | Outcome>): Promise<void> {
    this.inflight = this.inflight.then(async () => {
      const target = await this.target();
      if (target.kind === "restricted" || target.kind === "noRoot") return;
      if (target.kind === "noBinary") return this.report("warning", missingBinary, [this.settingsAction()]);
      let outcome: Outcome = {};
      try {
        outcome = (await op(target.client)) ?? {};
      } catch (e) {
        this.reportFailure(e, label);
        await this.load();
        return;
      }
      const message = outcome.message ?? successText(label);
      if (outcome.log) this.deps.notifications.log(outcome.log);
      if (message) this.report("info", message, outcome.log ? [this.outputAction()] : []);
      await this.load();
    });
    return this.inflight;
  }

  /**
   * Whether the active Root's manager allows the `ti` command `verb`, for an operation that asks the
   * user something first. A refusal is reported, as `mutate` would after the answer.
   */
  async allows(verb: string): Promise<boolean> {
    const target = await this.target();
    if (target.kind !== "ready") return true; // `mutate` reports what is missing
    try {
      checkAllowed(target.marker.managed, [verb]);
      return true;
    } catch (e) {
      this.reportFailure(e, undefined);
      return false;
    }
  }

  private reportFailure(e: unknown, label: OperationLabel | undefined): void {
    if (e instanceof ManagedRefusal) return this.deps.notifications.show({ level: "warning", message: `TicGit: ${e.message}`, actions: [] });
    if (isSpawnMissing(e)) return this.report("warning", missingBinary, [this.settingsAction()]);
    const outputAction = this.outputAction();
    if (e instanceof TicgitException) {
      const { args, result } = e;
      this.deps.notifications.log(`ti ${args.join(" ")} failed (exit ${result.exitCode})\n${result.stderr || result.stdout}\n`);
      const friendly = syncErrorText(label, e.message) ?? writeErrorText(e.message);
      if (friendly) return this.report("warning", friendly, [outputAction]);
      return this.report("error", { title: "Command didn't complete", body: e.message }, [outputAction]);
    }
    const text = e instanceof Error ? e.message : String(e);
    this.deps.notifications.log(`${text}\n`);
    this.report("error", { title: "Unexpected error", body: text }, [outputAction]);
  }

  private outputAction(): NotificationAction {
    return { label: "Open Output", run: () => this.deps.notifications.showOutput() };
  }

  private settingsAction(): NotificationAction {
    return { label: "Open Settings", run: () => this.deps.openSetting("ticgit.binaryPath") };
  }

  private report(level: NotificationLevel, message: Message, actions: NotificationAction[] = []): void {
    this.deps.notifications.show({ level, message: messageText(message), actions });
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

  /**
   * Everything a `ti` call needs, or which precondition stopped it: untrusted workspace, no active
   * Root, or `ti` not found. Roots are resolved before the binary, so a missing Root wins.
   */
  private async target(): Promise<Target> {
    if (!this.deps.trusted()) return { kind: "restricted" };
    const { roots, activeRoot: root, gitDisabled } = this.resolveRoots();
    if (root === null) return { kind: "noRoot", roots, gitDisabled };
    const binary = await this.deps.binary();
    if (binary === null) return { kind: "noBinary", roots, root, gitDisabled };
    const marker = await this.deps.marker(root);
    return { kind: "ready", roots, root, gitDisabled, marker, client: new TicgitClient(this.deps.runner, () => binary, root, marker.managed) };
  }

  private async load(): Promise<void> {
    const target = await this.target();
    if (target.kind === "restricted") {
      this.dispatch({ type: "restricted" });
      return;
    }
    if (target.kind === "noRoot") {
      this.dispatch({ type: "rootsChanged", roots: target.roots, activeRoot: null, gitDisabled: target.gitDisabled });
      return;
    }

    const { roots, root, gitDisabled } = target;
    this.dispatch({ type: "loadStarted", roots, activeRoot: root, gitDisabled });
    if (target.kind === "noBinary") {
      this.dispatch({ type: "failed", error: "", binaryMissing: true });
      return;
    }

    if (!(await this.deps.initialized(root))) {
      this.dispatch({ type: "uninitialized" });
      return;
    }

    this.reportMarkerProblem(root, target.marker.problem);
    try {
      const { client } = target;
      const tickets = await client.list();
      // Saved views are a nice-to-have facet: their failure never fails the load.
      const savedViews = await client.views().catch(() => []);
      let currentUser = this.userEmails.get(root);
      if (currentUser === undefined) {
        currentUser = await client.userEmail();
        this.userEmails.set(root, currentUser);
      }
      const metaRemoteConfigured = await this.probeMetaRemote(client, root);
      this.ghAvailable ??= await client.ghAvailable();
      this.dispatch({ type: "loaded", managed: target.marker.managed, tickets, savedViews, currentUser, metaRemoteConfigured, ghAvailable: this.ghAvailable });
    } catch (e) {
      this.dispatch({ type: "failed", error: errorText(e), binaryMissing: isSpawnMissing(e) });
    }
  }

  private reportMarkerProblem(root: string, problem: string | null): void {
    if (problem === null) return void this.markerProblems.delete(root);
    if (this.markerProblems.get(root) === problem) return;
    this.markerProblems.set(root, problem);
    this.report("warning", { title: `${MARKER_FILE} is ignored`, body: `This repository is treated as not managed: ${problem}.` });
  }

  private async probeMetaRemote(client: TicgitClient, root: string): Promise<boolean> {
    if (this.metaRemoteRoots.has(root)) return true;
    const configured = await client.metaRemoteConfigured();
    if (configured) this.metaRemoteRoots.add(root);
    return configured;
  }

  private dispatch(action: Action): void {
    const next = reduce(this.current, action);
    if (next === this.current) return;
    this.current = next;
    this.listeners.forEach((l) => l());
  }
}

/** What `target()` resolved: the client to use, or the precondition that failed. */
type Target =
  | { kind: "restricted" }
  | { kind: "noRoot"; roots: readonly string[]; gitDisabled: boolean }
  | { kind: "noBinary"; roots: readonly string[]; root: string; gitDisabled: boolean }
  | { kind: "ready"; roots: readonly string[]; root: string; gitDisabled: boolean; marker: MarkerReading; client: TicgitClient };

const missingBinary: Message = {
  title: "`ti` not found",
  body: "Install the ti CLI or set its path in the TicGit UI settings.",
};

const isSpawnMissing = (e: unknown): boolean => (e as { code?: unknown })?.code === "ENOENT";

function errorText(e: unknown): string {
  if (e instanceof TicgitException) return e.message;
  return e instanceof Error ? e.message : String(e);
}
