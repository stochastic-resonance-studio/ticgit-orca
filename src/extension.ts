import * as vscode from "vscode";
import { RealCommandRunner } from "./cli/commandRunner";
import type { HostCommand } from "./host/commands";
import { createTicgitHost } from "./host/ticgitHost";
import { createVscodeHostEnv } from "./vscode/vscodeHostEnv";
import { TicgitPanel } from "./webview/ticgitPanel";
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

  const panel = new TicgitPanel(context.extensionUri, (webview) => host.attach(webview));
  context.subscriptions.push({ dispose: () => panel.dispose() });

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
  register("ticgit.nextTicket", async () => {
    await host.execute("nextTicket");
    await revealView();
  });
  register("ticgit.openInEditor", () => panel.open()); // the same UI as an editor tab (ticket `bb9d10`)
  // The status bar item's click: reveal the view when hidden, else hide it. VS Code has no API that hides
  // one view: a view's own `ticgit.view.removeView` action is refused by VS Code's UI for the only view in a
  // container (and would drop the Activity Bar icon), and a container cannot be closed by id. While the
  // view is visible in the sidebar, the sidebar shows only the TicGit container (one container at a time),
  // so closing the sidebar hides exactly the TicGit view, which is the narrowest correct behavior.
  register("ticgit.toggleView", () => (provider.visible ? vscode.commands.executeCommand("workbench.action.closeSidebar") : revealView()));

  host.start();
}

export function deactivate(): void {}
