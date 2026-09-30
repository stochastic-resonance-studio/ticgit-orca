import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import * as vscode from "vscode";
import type { WebviewPort } from "../host/webviewPort";
import { pageHtml } from "./html";

/** The webview options both hosts (sidebar view, editor tab) need to serve the forked front end. */
export function webviewOptions(extensionUri: vscode.Uri): vscode.WebviewOptions {
  return { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(extensionUri, "media")] };
}

/** The page body is a build output that does not change while the extension runs: read once, on first use. */
let bodyHtml: Promise<string> | undefined;
function pageBody(extensionUri: vscode.Uri): Promise<string> {
  bodyHtml ??= readFile(vscode.Uri.joinPath(extensionUri, "media", "ticgit.body.html").fsPath, "utf8").catch((e) => {
    bodyHtml = undefined; // a failed read is retried on the next (re)build
    throw e;
  });
  return bodyHtml;
}

/** (Re)builds the page; a fresh nonce makes VS Code reload it even when the markup is the same. */
async function renderPage(webview: vscode.Webview, extensionUri: vscode.Uri): Promise<void> {
  const media = vscode.Uri.joinPath(extensionUri, "media");
  const uri = (file: string) => webview.asWebviewUri(vscode.Uri.joinPath(media, file)).toString();
  webview.html = pageHtml({
    cspSource: webview.cspSource,
    nonce: randomBytes(16).toString("base64"),
    cssUris: [uri("ticgit.css"), uri("theme.css")],
    scriptUris: [uri("ticgit.js"), uri("bridge.js")],
    body: await pageBody(extensionUri),
  });
}

/**
 * Builds the page without waiting. A failed asset read shows a minimal error page and a native error
 * message (the Reload View command retries), instead of leaving an empty view and an unhandled rejection.
 */
export function showPage(webview: vscode.Webview, extensionUri: vscode.Uri): void {
  renderPage(webview, extensionUri).catch((e) => {
    const reason = e instanceof Error ? e.message : String(e);
    webview.html = pageHtml({
      cspSource: webview.cspSource,
      nonce: "",
      cssUris: [],
      scriptUris: [],
      body: `<p>TicGit couldn't load its view: ${escapeHtml(reason)}</p><p>Run "TicGit: Reload View" to retry.</p>`,
    });
    void vscode.window.showErrorMessage(`TicGit: Couldn't load the view. ${reason}`);
  });
}

const escapeHtml = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The bridge's view of a webview: what the sidebar view and the editor tab share. `onDidChangeVisibility`
 * is the only part that differs (a `WebviewView` and a `WebviewPanel` report it differently).
 */
export function webviewPort(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  onDidChangeVisibility: WebviewPort["onDidChangeVisibility"],
): WebviewPort {
  return {
    postMessage: (message) => webview.postMessage(message),
    onDidReceiveMessage: (listener) => webview.onDidReceiveMessage(listener),
    onDidChangeVisibility,
    reload: () => showPage(webview, extensionUri),
  };
}
