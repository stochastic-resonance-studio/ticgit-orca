/** The slice of a VS Code `Webview` the bridge needs; satisfied structurally. */
export interface WebviewPort {
  postMessage(message: unknown): PromiseLike<boolean>;
  onDidReceiveMessage(listener: (message: unknown) => void): { dispose(): void };
  /** Fires when the view is shown or hidden; the bridge refreshes when it becomes visible. */
  /** Rebuild the page from scratch (Reload View); the new page posts `ready` again. */
  reload?(): void;
  onDidChangeVisibility?(listener: (visible: boolean) => void): { dispose(): void };
}
