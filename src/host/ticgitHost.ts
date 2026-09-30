import type { CommandRunner } from "../cli/commandRunner";
import { TicgitService } from "../service/ticgitService";
import { attachBridge } from "./bridge";
import type { HostEnv } from "./hostEnv";
import type { WebviewPort } from "./webviewPort";

export interface HostDeps {
  runner: CommandRunner;
  env: HostEnv;
  /** `ti` executable; defaults to PATH lookup. */
  binary?: () => string;
}

/** Composition root for everything that does not import `vscode`. */
export function createTicgitHost(deps: HostDeps) {
  const service = new TicgitService({
    runner: deps.runner,
    binary: deps.binary ?? (() => "ti"),
    gitEnabled: () => deps.env.git.enabled(),
    roots: () => deps.env.git.roots(),
  });
  let pending: Promise<unknown>[] = [];
  // Live Root discovery: repositories opening/closing and Git being toggled.
  const gitWatch = deps.env.git.onDidChange(() => void pending.push(service.rootsChanged()));

  return {
    attach(webview: WebviewPort) {
      return attachBridge(webview, service, (p) => pending.push(p), (id) => deps.env.openSetting(id));
    },
    dispose() {
      gitWatch.dispose();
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
