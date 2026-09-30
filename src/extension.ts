import * as vscode from "vscode";
import { RealCommandRunner } from "./cli/commandRunner";
import { createTicgitHost } from "./host/ticgitHost";
import { TicgitViewProvider } from "./webview/ticgitViewProvider";

export function activate(context: vscode.ExtensionContext): void {
  const host = createTicgitHost({
    runner: new RealCommandRunner(),
    // Hard-wired to the first workspace folder; ticket `4c5480` replaces it.
    env: { workspaceRoot: () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath },
  });

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      TicgitViewProvider.viewType,
      new TicgitViewProvider(context.extensionUri, (webview) => host.attach(webview)),
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
  );
}

export function deactivate(): void {}
