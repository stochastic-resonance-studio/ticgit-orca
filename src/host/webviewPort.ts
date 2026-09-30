/** The slice of a VS Code `Webview` the bridge needs; satisfied structurally. */
export interface WebviewPort {
  postMessage(message: unknown): PromiseLike<boolean>;
  onDidReceiveMessage(listener: (message: unknown) => void): { dispose(): void };
}
