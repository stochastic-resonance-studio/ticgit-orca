/** Roots as reported by the built-in `vscode.git` extension (ADR-0002). */
export interface GitRoots {
  /** False when the Git extension is disabled (`git.enabled`) or unavailable. */
  enabled(): boolean;
  /** Filesystem paths of the open repositories, in the order Git reports them. */
  roots(): readonly string[];
  /** Fires when a repository opens or closes, or Git is enabled or disabled. */
  onDidChange(listener: () => void): { dispose(): void };
}

/** The slice of the `vscode` surface the host needs; faked in tests. */
export interface HostEnv {
  git: GitRoots;
  /** Reveal a setting (by id, e.g. `git.enabled`) in the Settings UI. */
  openSetting(id: string): void;
}
