import { createTicgitHost } from "../../src/host/ticgitHost";
import type { HostEnv } from "../../src/host/hostEnv";
import type { WebviewPort } from "../../src/host/webviewPort";
import { FakeCommandRunner, type Reply, type Invocation } from "./fakeCommandRunner";

export interface HarnessOptions {
  /** First workspace folder the fake `vscode` surface reports; null = no folder open. */
  root?: string | null;
  script: (inv: Invocation) => Reply;
}

/**
 * Bridge test harness: the real host (client, service, bridge) over a fake
 * CommandRunner and a thin fake of the `vscode` surface. Tests send webview
 * messages in and assert what is posted back and which `ti` argv was run.
 */
export function createHarness(opts: HarnessOptions) {
  const runner = new FakeCommandRunner(opts.script);
  const env: HostEnv = { workspaceRoot: () => (opts.root === null ? undefined : (opts.root ?? "/repo")) };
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
    /** Deliver a message as if the webview page posted it, then let async work settle. */
    async send(msg: unknown) {
      listeners.forEach((l) => l(msg));
      await host.idle();
    },
    stateMessages: () => posted.filter((m) => m.command === "state").map((m) => m.state),
    lastState: () => posted.filter((m) => m.command === "state").at(-1)?.state,
  };
}
