import * as vscode from "vscode";
import { RealCommandRunner } from "./cli/commandRunner";
import type { HostCommand } from "./host/commands";
import { createTicgitHost } from "./host/ticgitHost";
import { createVscodeHostEnv } from "./vscode/vscodeHostEnv";
import { TicgitViewProvider } from "./webview/ticgitViewProvider";

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const host = createTicgitHost({
    runner: new RealCommandRunner(),
    env: await createVscodeHostEnv(context),
  });
  context.subscriptions.push({ dispose: () => host.dispose() });

  const provider = new TicgitViewProvider(context.extensionUri, (webview) => host.attach(webview));
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(TicgitViewProvider.viewType, provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
  );

  // Palette commands map one-to-one onto host commands (no default keybindings, ticket `4e03a0`).
  const register = (id: string, run: () => unknown) => context.subscriptions.push(vscode.commands.registerCommand(id, run));
  const hostCommand = (id: string, command: HostCommand) => register(id, () => host.execute(command));
  const revealView = () => vscode.commands.executeCommand(`${TicgitViewProvider.viewType}.focus`);
  hostCommand("ticgit.refresh", "refresh");
  hostCommand("ticgit.sync", "sync");
  hostCommand("ticgit.push", "push");
  hostCommand("ticgit.importGh", "importGh");
  hostCommand("ticgit.reloadView", "reloadView");
  register("ticgit.newTicket", async () => {
    await host.execute("newTicket"); // queued or posted first, so a view opened by the reveal finds it
    await revealView();
  });
  // Stub until the editor tab lands (ticket `bb9d10`); registered so the command already exists.
  register("ticgit.openInEditor", () => vscode.window.showInformationMessage("TicGit: Open in Editor is not available yet."));
  // The status bar item's click.
  register("ticgit.toggleView", () => (provider.visible ? vscode.commands.executeCommand("workbench.action.closeSidebar") : revealView()));

  host.start();
}

export function deactivate(): void {}
