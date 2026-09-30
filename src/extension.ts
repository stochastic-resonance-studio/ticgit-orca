import * as vscode from "vscode";
import { RealCommandRunner } from "./cli/commandRunner";
import { createTicgitHost } from "./host/ticgitHost";
import { createVscodeHostEnv } from "./vscode/vscodeHostEnv";
import { TicgitViewProvider } from "./webview/ticgitViewProvider";

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const host = createTicgitHost({
    runner: new RealCommandRunner(),
    env: await createVscodeHostEnv(context),
  });
  context.subscriptions.push({ dispose: () => host.dispose() });

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      TicgitViewProvider.viewType,
      new TicgitViewProvider(context.extensionUri, (webview) => host.attach(webview)),
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
  );
}

export function deactivate(): void {}
