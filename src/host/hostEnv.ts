/** The slice of the `vscode` surface the host needs; faked in tests. */
export interface HostEnv {
  /** Filesystem path of the first workspace folder, if any. Ticket 3 replaces this with Roots from the Git API. */
  workspaceRoot(): string | undefined;
}
