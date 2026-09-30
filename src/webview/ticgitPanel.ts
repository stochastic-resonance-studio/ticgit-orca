import * as vscode from "vscode";
import type { WebviewPort } from "../host/webviewPort";
import { renderPage, webviewOptions } from "./page";

/**
 * The same UI as an editor tab (ticket `bb9d10`), for a wide board. At most one tab: opening
 * again reveals it. It is attached to the one host like the sidebar, so both get the same pushes,
 * and `retainContextWhenHidden` keeps filters, mode and the open drawer while it is hidden.
 */
export class TicgitPanel {
  static readonly viewType = "ticgit.editor";

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly attach: (webview: WebviewPort) => vscode.Disposable,
  ) {}

  private panel: vscode.WebviewPanel | undefined;

  /** Closes the tab (extension shutdown), which detaches it from the host. */
  dispose(): void {
    this.panel?.dispose();
  }

  /** Opens the tab, or brings the existing one to the front. */
  open(): void {
    if (this.panel) {
      this.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel(TicgitPanel.viewType, "TicGit", vscode.ViewColumn.Active, {
      ...webviewOptions(this.extensionUri),
      retainContextWhenHidden: true,
    });
    this.panel = panel;
    renderPage(panel.webview, this.extensionUri);
    const port: WebviewPort = {
      postMessage: (message) => panel.webview.postMessage(message),
      onDidReceiveMessage: (listener) => panel.webview.onDidReceiveMessage(listener),
      onDidChangeVisibility: (listener) => panel.onDidChangeViewState(() => listener(panel.visible)),
      reload: () => renderPage(panel.webview, this.extensionUri),
    };
    const attached = this.attach(port);
    panel.onDidDispose(() => {
      this.panel = undefined;
      attached.dispose();
    });
  }
}
