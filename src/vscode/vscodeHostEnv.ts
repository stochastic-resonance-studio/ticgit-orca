import * as vscode from "vscode";
import type { GitRoots, HostEnv } from "../host/hostEnv";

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
  return { git: await createGitRoots(context), openSetting: (id) => void openSetting(id) };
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
