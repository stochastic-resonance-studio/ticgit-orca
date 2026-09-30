import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import * as vscode from "vscode";
import type { WebviewPort } from "../host/webviewPort";
import { pageHtml } from "./html";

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
    view.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "media")] };
    this.render(view);
    const port: WebviewPort = {
      postMessage: (message) => view.webview.postMessage(message),
      onDidReceiveMessage: (listener) => view.webview.onDidReceiveMessage(listener),
      onDidChangeVisibility: (listener) => view.onDidChangeVisibility(() => listener(view.visible)),
      reload: () => this.render(view),
    };
    const attached = this.attach(port);
    view.onDidDispose(() => {
      if (this.view === view) this.view = undefined;
      attached.dispose();
    });
  }

  /** (Re)builds the page; a fresh nonce makes VS Code reload it even when the markup is the same. */
  private render(view: vscode.WebviewView): void {
    const media = vscode.Uri.joinPath(this.extensionUri, "media");
    const uri = (file: string) => view.webview.asWebviewUri(vscode.Uri.joinPath(media, file)).toString();
    view.webview.html = pageHtml({
      cspSource: view.webview.cspSource,
      nonce: randomBytes(16).toString("base64"),
      cssUris: [uri("ticgit.css"), uri("theme.css")],
      scriptUris: [uri("ticgit.js"), uri("bridge.js")],
      body: readFileSync(vscode.Uri.joinPath(media, "ticgit.body.html").fsPath, "utf8"),
    });
  }
}
