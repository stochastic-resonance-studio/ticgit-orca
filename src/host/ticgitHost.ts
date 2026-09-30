import type { CommandRunner } from "../cli/commandRunner";
import { locateBinary } from "../cli/binaryLocator";
import { TicgitService } from "../service/ticgitService";
import { attachBridge } from "./bridge";
import { createGitMetaWatch } from "./gitMetaWatch";
import type { HostEnv } from "./hostEnv";
import type { WebviewPort } from "./webviewPort";

export interface HostDeps {
  runner: CommandRunner;
  env: HostEnv;
}

/** Composition root for everything that does not import `vscode`. */
export function createTicgitHost(deps: HostDeps) {
  const service = new TicgitService({
    runner: deps.runner,
    binary: () => locateBinary(deps.env.config.binaryPath(), deps.env.system),
    trusted: () => deps.env.trust.trusted(),
    gitEnabled: () => deps.env.git.enabled(),
    roots: () => deps.env.git.roots(),
    notifications: deps.env.notifications,
    openSetting: (id) => deps.env.openSetting(id),
  });
  let pending: Promise<unknown>[] = [];
  // Live Root discovery: repositories opening/closing and Git being toggled.
  const gitWatch = deps.env.git.onDidChange(() => void pending.push(service.rootsChanged()));

  // Trusting the workspace lifts the gate: load what was withheld.
  const trustWatch = deps.env.trust.onDidGrant(() => void pending.push(service.refresh()));

  // Live refresh: watchers follow the resolved Roots and the "Watch git-meta" setting.
  const watch = createGitMetaWatch({ runner: deps.runner, env: deps.env, service, onWork: (p) => void pending.push(p) });
  const stateWatch = service.onDidChange(watch.sync);
  const settingWatch = deps.env.config.onDidChange(watch.sync);

  return {
    attach(webview: WebviewPort) {
      return attachBridge(
        webview,
        service,
        (p) => pending.push(p),
        (id) => deps.env.openSetting(id),
        () => deps.env.manageTrust(),
        deps.env.config,
      );
    },
    dispose() {
      gitWatch.dispose();
      trustWatch.dispose();
      stateWatch.dispose();
      settingWatch.dispose();
      watch.dispose();
    },
    /** Resolves once all work started by webview messages has finished (tests). */
    async idle() {
      while (pending.length) {
        const batch = pending;
        pending = [];
        await Promise.all(batch);
      }
    },
  };
}
