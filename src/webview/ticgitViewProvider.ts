import * as vscode from "vscode";
import type { WebviewPort } from "../host/webviewPort";
import { renderPage, webviewOptions } from "./page";

/** Serves the forked front end (media/) into a webview and hands its message port to `attach`. */
export class TicgitViewProvider implements vscode.WebviewViewProvider {
  static readonly viewType = "ticgit.view";

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly attach: (webview: WebviewPort) => vscode.Disposable,
  ) {}

  private view: vscode.WebviewView | undefined;

  /** Whether the sidebar view is currently shown (the status bar click toggles on it). */
  get visible(): boolean {
    return this.view?.visible ?? false;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = webviewOptions(this.extensionUri);
    renderPage(view.webview, this.extensionUri);
    const port: WebviewPort = {
      postMessage: (message) => view.webview.postMessage(message),
      onDidReceiveMessage: (listener) => view.webview.onDidReceiveMessage(listener),
      onDidChangeVisibility: (listener) => view.onDidChangeVisibility(() => listener(view.visible)),
      reload: () => renderPage(view.webview, this.extensionUri),
    };
    const attached = this.attach(port);
    view.onDidDispose(() => {
      if (this.view === view) this.view = undefined;
      attached.dispose();
    });
  }
}
