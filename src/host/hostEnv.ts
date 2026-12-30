import type { SystemProbe } from "../cli/binaryLocator";
import type { MarkerReading } from "../cli/managedMarker";
import type { Notifications } from "../service/notifications";

export type { NotificationAction, NotificationLevel, Notifications } from "../service/notifications";

/** Roots as reported by the built-in `vscode.git` extension (ADR-0002). */
export interface GitRoots {
  /** False when the Git extension is disabled (`git.enabled`) or unavailable. */
  enabled(): boolean;
  /** Filesystem paths of the open repositories, in the order Git reports them. */
  roots(): readonly string[];
  /** Fires when a repository opens or closes, or Git is enabled or disabled. */
  onDidChange(listener: () => void): { dispose(): void };
}

/** Workspace Trust: in Restricted Mode the extension does nothing. */
export interface WorkspaceTrust {
  trusted(): boolean;
  /** Fires when the user trusts the workspace. */
  onDidGrant(listener: () => void): { dispose(): void };
}

/** `<git common dir>/ticgit-ui/open.json`, where another plugin asks for a Ticket (docs/open-request.md). */
export interface OpenRequestFile {
  /** The raw text; null when there is no request. */
  read(): Promise<string | null>;
  /** Deletes the request, unless a newer one has replaced `text`. */
  remove(text: string): Promise<void>;
  /** `onEvent` fires when the file may have changed. Dispose to stop watching. */
  watch(onEvent: () => void): { dispose(): void };
}

/** The slice of the `vscode` surface the host needs; faked in tests. */
export interface HostEnv {
  git: GitRoots;
  trust: WorkspaceTrust;
  /** Open the Workspace Trust manager so the user can trust this workspace. */
  manageTrust(): void;
  config: {
    /** The user's `ticgit.binaryPath`; empty when unset. Never a workspace value. */
    binaryPath(): string;
    /** Raw `ticgit.*` settings by bare key (`blockedDragPolicy`, `watchGitMeta`, ...); unvalidated, unset keys absent. */
    ui(): Readonly<Record<string, unknown>>;
    /** Fires when any `ticgit.*` setting changes. */
    onDidChange(listener: () => void): { dispose(): void };
  };
  /**
   * Watch files under a git dir (one VS Code file-system watcher), matched by `pattern`, a glob
   * relative to `dir`; `onEvent` fires for every create, change or delete. Dispose to stop watching.
   */
  watchGitDir(dir: string, pattern: string, onEvent: () => void): { dispose(): void };
  /** The open request file of a Root's repository, shared by its worktrees; null when git cannot locate the repository. */
  openRequestFile(root: string): Promise<OpenRequestFile | null>;
  /** The status bar item: `show(text)` sets it, `show(null)` hides it. Clicking it toggles the TicGit view. */
  statusBar: { show(text: string | null): void };
  notifications: Notifications;
  /** Whether the Root holds `ti`'s metadata store (CONTEXT.md: Initialized). */
  initialized(root: string): Promise<boolean>;
  /** What the Root's marker says (CONTEXT.md: Managed Root). */
  marker(root: string): Promise<MarkerReading>;
  system: SystemProbe;
  /** Reveal a setting (by id, e.g. `git.enabled`) in the Settings UI. */
  openSetting(id: string): void;
  /** System clipboard access (ticket `b31e9a`). */
  clipboard: { writeText(text: string): Promise<void> };
}
