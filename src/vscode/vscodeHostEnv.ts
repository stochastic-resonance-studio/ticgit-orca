import { access, constants, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter } from "node:path";
import * as vscode from "vscode";
import type { SystemProbe } from "../cli/binaryLocator";
import { isInitialized } from "../cli/initialized";
import type { GitRoots, HostEnv, Notifications, WorkspaceTrust } from "../host/hostEnv";

// The slice of the built-in `vscode.git` extension API we consume (its
// `git.d.ts` is not shipped as a package).
interface GitRepository {
  readonly rootUri: vscode.Uri;
}
interface GitApi {
  readonly repositories: readonly GitRepository[];
  readonly onDidOpenRepository: vscode.Event<GitRepository>;
  readonly onDidCloseRepository: vscode.Event<GitRepository>;
}
interface GitExtension {
  readonly enabled: boolean;
  readonly onDidChangeEnablement: vscode.Event<boolean>;
  getAPI(version: 1): GitApi;
}

/** Roots from the built-in Git extension (ADR-0002). Activates it, so call once at startup. */
export async function createVscodeHostEnv(context: vscode.ExtensionContext): Promise<HostEnv> {
  return {
    git: await createGitRoots(context),
    trust: createWorkspaceTrust(context),
    manageTrust: () => void vscode.commands.executeCommand("workbench.trust.manage"),
    openSetting: (id) => void openSetting(id),
    statusBar: createStatusBar(context),
    notifications: createNotifications(context),
    config: createConfig(context),
    watchGitDir: watchGitDir,
    initialized: isInitialized,
    system: createSystemProbe(),
    clipboard: { writeText: (text) => Promise.resolve(vscode.env.clipboard.writeText(text)) },
  };
}

/** The status bar item; a click runs `ticgit.toggleView` (registered in extension.ts). */
function createStatusBar(context: vscode.ExtensionContext): HostEnv["statusBar"] {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 0);
  item.name = "TicGit";
  item.tooltip = "Toggle the TicGit view";
  item.command = "ticgit.toggleView";
  context.subscriptions.push(item);
  return {
    show(text) {
      if (text === null) item.hide();
      else {
        item.text = `$(issues) ${text}`;
        item.show();
      }
    },
  };
}

/** Native messages with buttons; full `ti` stderr goes to the "TicGit" Output channel. */
function createNotifications(context: vscode.ExtensionContext): Notifications {
  const channel = vscode.window.createOutputChannel("TicGit");
  context.subscriptions.push(channel);
  const showByLevel = {
    info: (m: string, ...items: string[]) => vscode.window.showInformationMessage(m, ...items),
    warning: (m: string, ...items: string[]) => vscode.window.showWarningMessage(m, ...items),
    error: (m: string, ...items: string[]) => vscode.window.showErrorMessage(m, ...items),
  };
  return {
    show({ level, message, actions }) {
      void showByLevel[level](message, ...actions.map((a) => a.label)).then((picked) =>
        actions.find((a) => a.label === picked)?.run(),
      );
    },
    confirm: async (message, acceptLabel) =>
      (await vscode.window.showWarningMessage(message, { modal: true }, acceptLabel)) === acceptLabel,
    log: (text) => channel.append(text),
    showOutput: () => channel.show(true),
  };
}

function createWorkspaceTrust(context: vscode.ExtensionContext): WorkspaceTrust {
  const granted = new vscode.EventEmitter<void>();
  context.subscriptions.push(granted, vscode.workspace.onDidGrantWorkspaceTrust(() => granted.fire()));
  return { trusted: () => vscode.workspace.isTrusted, onDidGrant: (listener) => granted.event(listener) };
}

const UI_SETTINGS = ["watchGitMeta", "defaultView", "defaultListTree", "defaultGroupByEpic", "blockedDragPolicy", "showRelationshipBadges"];

function createConfig(context: vscode.ExtensionContext): HostEnv["config"] {
  const changed = new vscode.EventEmitter<void>();
  context.subscriptions.push(
    changed,
    vscode.workspace.onDidChangeConfiguration((e) => e.affectsConfiguration("ticgit") && changed.fire()),
  );
  return {
    binaryPath: userBinaryPath,
    ui() {
      const cfg = vscode.workspace.getConfiguration("ticgit");
      return Object.fromEntries(UI_SETTINGS.map((key) => [key, cfg.get(key)]));
    },
    onDidChange: (listener) => changed.event(listener),
  };
}

/**
 * `ticgit.binaryPath` is `machine`-scoped, so VS Code already refuses to read it
 * from workspace settings; only the user-level value is taken here as well, so a
 * repository can never point the extension at its own executable.
 */
function userBinaryPath(): string {
  const setting = vscode.workspace.getConfiguration("ticgit").inspect<string>("binaryPath");
  return setting?.globalValue ?? setting?.defaultValue ?? "";
}

/**
 * One VS Code file-system watcher on `pattern` under a git dir. VS Code watches folders outside the
 * workspace (a worktree's or submodule's git dir) through a `RelativePattern` base.
 */
function watchGitDir(dir: string, pattern: string, onEvent: () => void): vscode.Disposable {
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(dir), pattern));
  return vscode.Disposable.from(watcher, watcher.onDidCreate(onEvent), watcher.onDidChange(onEvent), watcher.onDidDelete(onEvent));
}

function createSystemProbe(): SystemProbe {
  return {
    pathDirs: () => (process.env.PATH ?? "").split(delimiter),
    home: () => homedir(),
    isWindows: process.platform === "win32",
    async isExecutable(file) {
      try {
        if (!(await stat(file)).isFile()) return false;
        await access(file, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    },
  };
}

async function createGitRoots(context: vscode.ExtensionContext): Promise<GitRoots> {
  const changed = new vscode.EventEmitter<void>();
  context.subscriptions.push(changed);

  const extension = vscode.extensions.getExtension<GitExtension>("vscode.git");
  const git = extension ? await extension.activate() : undefined;

  let api: GitApi | undefined;
  let apiListeners: vscode.Disposable[] = [];
  // `getAPI` throws while Git is disabled, so (re)acquire it on every enablement change.
  const acquire = () => {
    apiListeners.forEach((d) => d.dispose());
    apiListeners = [];
    api = undefined;
    if (!git?.enabled) return;
    try {
      api = git.getAPI(1);
      apiListeners = [api.onDidOpenRepository(() => changed.fire()), api.onDidCloseRepository(() => changed.fire())];
    } catch {
      api = undefined;
    }
  };
  acquire();
  if (git) {
    context.subscriptions.push(
      git.onDidChangeEnablement(() => {
        acquire();
        changed.fire();
      }),
    );
  }
  context.subscriptions.push({ dispose: () => apiListeners.forEach((d) => d.dispose()) });

  return {
    enabled: () => api !== undefined,
    roots: () => api?.repositories.map((r) => r.rootUri.fsPath) ?? [],
    onDidChange: (listener) => changed.event(listener),
  };
}

const openSetting = (id: string) => vscode.commands.executeCommand("workbench.action.openSettings", `@id:${id}`);
