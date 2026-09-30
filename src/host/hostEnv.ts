/** The slice of the `vscode` surface the host needs; faked in tests. */
export interface HostEnv {
  /** Filesystem path of the Root to operate on, if any. Hard-wired to the first workspace folder until ticket `4c5480` replaces it with Roots from the Git API (ADR-0002). */
  workspaceRoot(): string | undefined;
}
