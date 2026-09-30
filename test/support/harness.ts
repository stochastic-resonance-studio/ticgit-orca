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
  /** Whether the workspace is trusted (default true). */
  trusted?: boolean;
  /** The `ticgit.binaryPath` user setting (default: unset). */
  binaryPath?: string;
  /** Directories on the process PATH (default: `[DEFAULT_BIN_DIR]`). */
  pathDirs?: string[];
  /** The user's home directory (default: `/home/user`). */
  home?: string;
  /** Files that exist and are executable (default: `[DEFAULT_TI]`); tests may mutate it. */
  executables?: string[];
  script: (inv: Invocation) => Reply;
}

export const DEFAULT_BIN_DIR = "/opt/bin";
/** Where the default harness finds `ti`, and so the exe of every recorded invocation. */
export const DEFAULT_TI = `${DEFAULT_BIN_DIR}/ti`;

/**
 * Bridge test harness: the real host (client, service, bridge) over a fake
 * CommandRunner and a thin fake of the `vscode` surface. Tests send webview
 * messages in and assert what is posted back and which `ti` argv was run.
 */
export function createHarness(opts: HarnessOptions) {
  const runner = new FakeCommandRunner(opts.script);
  const git = createFakeGit(opts);
  const openedSettings: string[] = [];
  const trust = createFakeTrust(opts.trusted ?? true);
  let trustManagerOpened = 0;
  const executables = opts.executables ?? [DEFAULT_TI];
  const env: HostEnv = {
    git,
    trust,
    openSetting: (id) => void openedSettings.push(id),
    manageTrust: () => void trustManagerOpened++,
    config: { binaryPath: () => opts.binaryPath ?? "" },
    system: {
      pathDirs: () => opts.pathDirs ?? [DEFAULT_BIN_DIR],
      home: () => opts.home ?? "/home/user",
      isWindows: false,
      isExecutable: (file) => executables.includes(file),
    },
  };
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
    /** How many times the page asked to open the Workspace Trust manager. */
    trustManagerOpened: () => trustManagerOpened,
    /** Drive the fake workspace trust the way VS Code would. */
    trust: { grant: trust.grant },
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

/** Fake workspace trust: a flag plus the "trust granted" event. */
function createFakeTrust(initial: boolean) {
  let trusted = initial;
  const listeners = new Set<() => void>();
  return {
    trusted: () => trusted,
    onDidGrant: (l: () => void) => {
      listeners.add(l);
      return { dispose: () => void listeners.delete(l) };
    },
    grant() {
      trusted = true;
      listeners.forEach((l) => l());
    },
  };
}
