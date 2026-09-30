import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import * as vscode from "vscode";
import { pageHtml } from "./html";

/** The webview options both hosts (sidebar view, editor tab) need to serve the forked front end. */
export function webviewOptions(extensionUri: vscode.Uri): vscode.WebviewOptions {
  return { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(extensionUri, "media")] };
}

/** (Re)builds the page; a fresh nonce makes VS Code reload it even when the markup is the same. */
export function renderPage(webview: vscode.Webview, extensionUri: vscode.Uri): void {
  const media = vscode.Uri.joinPath(extensionUri, "media");
  const uri = (file: string) => webview.asWebviewUri(vscode.Uri.joinPath(media, file)).toString();
  webview.html = pageHtml({
    cspSource: webview.cspSource,
    nonce: randomBytes(16).toString("base64"),
    cssUris: [uri("ticgit.css"), uri("theme.css")],
    scriptUris: [uri("ticgit.js"), uri("bridge.js")],
    body: readFileSync(vscode.Uri.joinPath(media, "ticgit.body.html").fsPath, "utf8"),
  });
}
