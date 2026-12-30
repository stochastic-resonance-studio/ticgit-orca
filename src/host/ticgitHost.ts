import type { CommandRunner } from "../cli/commandRunner";
import { locateBinary } from "../cli/binaryLocator";
import { TicgitService } from "../service/ticgitService";
import { attachBridge, newTicketMessage } from "./bridge";
import { tiOperations, type HostCommand } from "./commands";
import { createGitMetaWatch } from "./gitMetaWatch";
import type { HostEnv } from "./hostEnv";
import { createOpenRequests } from "./openRequest";
import { statusText } from "./statusText";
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
    initialized: (root) => deps.env.initialized(root),
    marker: (root) => deps.env.marker(root),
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

  // Status bar: follows the state, so it stays right with no view open. Only changes reach VS Code.
  let shownStatus: string | null | undefined;
  const syncStatusBar = () => {
    const text = statusText(service.state);
    if (text === shownStatus) return;
    shownStatus = text;
    deps.env.statusBar.show(text);
  };
  const statusWatch = service.onDidChange(syncStatusBar);

  // Pages currently attached (Side view, later an editor tab), and a New Ticket request that found none.
  const ports = new Set<WebviewPort>();
  let newTicketPending = false;
  let gotoPendingId: string | null = null;
  const postGoto = (id: string) => ports.forEach((p) => void p.postMessage({ command: "goto", id }));
  const openRequests = createOpenRequests({ env: deps.env, service, goto: postGoto, onWork: (p) => void pending.push(p) });
  const settingWatch = deps.env.config.onDidChange(watch.sync);

  const track = (work: Promise<void>): Promise<void> => {
    pending.push(work);
    return work;
  };

  const runNext = async (): Promise<void> => {
    const picked = await service.next();
    if (picked) {
      if (ports.size === 0) {
        gotoPendingId = picked.id;
      } else {
        postGoto(picked.id);
      }
    }
  };

  return {
    /** Extension activated: load once so the status bar is right before any view opens. */
    start() {
      track(service.refresh());
    },
    /**
     * A Command Palette command, toolbar button or status bar click. They run the same operations
     * as the page's messages, so they work with no view open.
     */
    execute(command: HostCommand): Promise<void> {
      switch (command) {
        case "nextTicket":
          return track(runNext());
        case "newTicket":
          // Without a page the request waits for the first `ready`.
          if (ports.size === 0) newTicketPending = true;
          else ports.forEach((p) => void p.postMessage(newTicketMessage));
          return Promise.resolve();
        case "reloadView": {
          const reloadable = [...ports].filter((p) => p.reload);
          // A rebuilt page posts `ready`, which reloads the data; with none to rebuild, reload it here.
          if (reloadable.length === 0) return track(service.refresh());
          reloadable.forEach((p) => p.reload!());
          return Promise.resolve();
        }
        case "refresh":
          return track(service.refresh());
        default:
          return track(tiOperations[command](service));
      }
    },
    attach(webview: WebviewPort) {
      ports.add(webview);
      const bridge = attachBridge(webview, {
        service,
        env: deps.env,
        onWork: (p) => pending.push(p),
        takeNewTicketRequest: () => {
          const requested = newTicketPending;
          newTicketPending = false;
          return requested;
        },
        takeGotoRequest: () => {
          const id = gotoPendingId;
          gotoPendingId = null;
          return id;
        },
        onNext: runNext,
        onPageMessage: openRequests.onPageMessage,
      });
      return {
        dispose() {
          ports.delete(webview);
          bridge.dispose();
        },
      };
    },
    dispose() {
      statusWatch.dispose();
      gitWatch.dispose();
      trustWatch.dispose();
      stateWatch.dispose();
      settingWatch.dispose();
      openRequests.dispose();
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
