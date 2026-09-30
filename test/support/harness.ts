import { createTicgitHost } from "../../src/host/ticgitHost";
import type { HostEnv } from "../../src/host/hostEnv";
import type { WebviewPort } from "../../src/host/webviewPort";
import { FakeCommandRunner, type Reply, type Invocation } from "./fakeCommandRunner";

export interface HarnessOptions {
  /** Root the fake Git API reports; null = no Root available. Shorthand for `roots`. */
  root?: string | null;
  /** Roots the fake Git API reports, in order. */
  roots?: string[];
  /** Whether the fake Git extension is enabled (default true). */
  gitEnabled?: boolean;
  script: (inv: Invocation) => Reply;
}

/**
 * Bridge test harness: the real host (client, service, bridge) over a fake
 * CommandRunner and a thin fake of the `vscode` surface. Tests send webview
 * messages in and assert what is posted back and which `ti` argv was run.
 */
export function createHarness(opts: HarnessOptions) {
  const runner = new FakeCommandRunner(opts.script);
  const git = createFakeGit(opts);
  const openedSettings: string[] = [];
  const env: HostEnv = { git, openSetting: (id) => void openedSettings.push(id) };
  const host = createTicgitHost({ runner, env });

  const posted: any[] = [];
  const listeners: Array<(msg: unknown) => void> = [];
  const webview: WebviewPort = {
    postMessage: (msg) => {
      posted.push(msg);
      return Promise.resolve(true);
    },
    onDidReceiveMessage: (l) => {
      listeners.push(l);
      return { dispose: () => listeners.splice(listeners.indexOf(l), 1) };
    },
  };
  host.attach(webview);

  return {
    runner,
    posted,
    openedSettings,
    /** Drive the fake Git extension the way VS Code would. */
    git: {
      openRepository: git.open,
      closeRepository: git.close,
      setEnabled: git.setEnabled,
    },
    /** Let async work started outside a webview message (Git events) settle. */
    idle: () => host.idle(),
    /** Deliver a message as if the webview page posted it, then let async work settle. */
    async send(msg: unknown) {
      listeners.forEach((l) => l(msg));
      await host.idle();
    },
    stateMessages: () => posted.filter((m) => m.command === "state").map((m) => m.state),
    lastState: () => posted.filter((m) => m.command === "state").at(-1)?.state,
  };
}

/** Fake `vscode.git`: a mutable repository list plus the change event. */
function createFakeGit(opts: HarnessOptions) {
  let roots = opts.roots ?? (opts.root === null ? [] : [opts.root ?? "/repo"]);
  let enabled = opts.gitEnabled ?? true;
  const listeners = new Set<() => void>();
  const fire = () => listeners.forEach((l) => l());
  return {
    enabled: () => enabled,
    roots: () => roots,
    onDidChange: (l: () => void) => {
      listeners.add(l);
      return { dispose: () => void listeners.delete(l) };
    },
    open(root: string) {
      roots = [...roots, root];
      fire();
    },
    close(root: string) {
      roots = roots.filter((r) => r !== root);
      fire();
    },
    setEnabled(value: boolean) {
      enabled = value;
      fire();
    },
  };
}
