import { createTicgitHost } from "../../src/host/ticgitHost";
import type { HostEnv, NotificationAction, NotificationLevel } from "../../src/host/hostEnv";
import type { HostCommand } from "../../src/host/commands";
import type { WebviewPort } from "../../src/host/webviewPort";
import { unmanaged, type MarkerReading } from "../../src/cli/managedMarker";
import type { CommandRunner } from "../../src/cli/commandRunner";
import { FakeCommandRunner, type ScriptReply, type Invocation } from "./fakeCommandRunner";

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
  /** Raw values of the live-applied UI settings (`ticgit.<key>`), as the user typed them; unset = absent. */
  settings?: Record<string, unknown>;
  /** What the user answers to a modal confirmation: true = accepts (default false = cancels). */
  confirmAnswer?: boolean;
  /** The clipboard rejects every write. */
  clipboardFails?: boolean;
  /** Whether the Root holds `ti`'s metadata store (CONTEXT.md: Initialized; default true). */
  initialized?: boolean | ((root: string) => boolean);
  /** What the Root's marker says (CONTEXT.md: Managed Root; default none). Asked on every operation. */
  marker?: (root: string) => MarkerReading | Promise<MarkerReading>;
  /** The git common dir a Root's open request lives in (default: the Root itself, so none is shared). */
  commonDir?: (root: string) => string;
  /** No webview is attached at first (sidebar never opened); `showView()` attaches it. */
  hidden?: boolean;
  script: (inv: Invocation) => ScriptReply;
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
  return assemble(opts, new FakeCommandRunner(opts.script));
}

/**
 * The same harness over a real CommandRunner (the integration test against a real `ti`):
 * only the fake `vscode` surface is fake, so the recorded-argv helpers of the fake runner do not exist.
 */
export function createRealRunnerHarness(opts: Omit<HarnessOptions, "script">, runner: CommandRunner) {
  return assemble({ ...opts, script: () => { throw new Error("a real runner is not scripted"); } }, runner);
}

function assemble<R extends CommandRunner>(opts: HarnessOptions, runner: R) {
  const git = createFakeGit(opts);
  const openedSettings: string[] = [];
  const notifications: Array<{ level: NotificationLevel; message: string; actions: NotificationAction[] }> = [];
  const confirmations: Array<{ message: string; button: string }> = [];
  const copied: string[] = [];
  const output: string[] = [];
  let outputShown = 0;
  const trust = createFakeTrust(opts.trusted ?? true);
  let trustManagerOpened = 0;
  const watchers: Array<{ dir: string; pattern: string; disposed: boolean; fire: () => void }> = [];
  const requests = new Map<string, string>();
  const requestListeners = new Map<() => void, string>();
  const commonDir = opts.commonDir ?? ((root: string) => root);
  const executables = opts.executables ?? [DEFAULT_TI];
  let statusBarText: string | null = null;
  let settings: Record<string, unknown> = { ...opts.settings };
  const settingListeners = new Set<() => void>();
  const env: HostEnv = {
    git,
    trust,
    openSetting: (id) => void openedSettings.push(id),
    manageTrust: () => void trustManagerOpened++,
    statusBar: { show: (text) => void (statusBarText = text) },
    notifications: {
      show: (n) => void notifications.push(n),
      confirm: (message, button) => {
        confirmations.push({ message, button });
        return Promise.resolve(opts.confirmAnswer ?? false);
      },
      log: (text) => void output.push(text),
      showOutput: () => void outputShown++,
    },
    config: {
      binaryPath: () => opts.binaryPath ?? "",
      ui: () => settings,
      onDidChange: (l) => {
        settingListeners.add(l);
        return { dispose: () => void settingListeners.delete(l) };
      },
    },
    watchGitDir: (dir, pattern, onEvent) => {
      const watcher = { dir, pattern, disposed: false, fire: onEvent };
      watchers.push(watcher);
      return { dispose: () => void (watcher.disposed = true) };
    },
    openRequestFile: async (root) => {
      const dir = commonDir(root);
      return {
        read: async () => requests.get(dir) ?? null,
        remove: async (text) => void (requests.get(dir) === text && requests.delete(dir)),
        watch: (onEvent) => {
          const listener = () => onEvent();
          requestListeners.set(listener, dir);
          return { dispose: () => void requestListeners.delete(listener) };
        },
      };
    },
    system: {
      pathDirs: () => opts.pathDirs ?? [DEFAULT_BIN_DIR],
      home: () => opts.home ?? "/home/user",
      isWindows: false,
      isExecutable: async (file) => executables.includes(file),
    },
    initialized: (root: string) => {
      const init = opts.initialized ?? true;
      return Promise.resolve(typeof init === "function" ? init(root) : init);
    },
    marker: async (root) => (await opts.marker?.(root)) ?? unmanaged,
    clipboard: {
      writeText: async (t) => {
        if (opts.clipboardFails) throw new Error("clipboard unavailable");
        copied.push(t);
      },
    },
  };
  const host = createTicgitHost({ runner, env });

  const primary = createFakePort();
  const posted = primary.posted;
  const webview = primary.port;
  const visibilityListeners = primary.visibilityListeners;
  const listeners = primary.listeners;
  let attached: { dispose(): void } | null = opts.hidden ? null : host.attach(webview);

  return {
    runner,
    posted,
    openedSettings,
    /** Native notifications raised, in order, with the labels of their buttons. */
    notifications: () => notifications.map((n) => ({ level: n.level, message: n.message, buttons: n.actions.map((a) => a.label) })),
    /** Modal confirmations asked of the user, in order, with the label of the accepting button. */
    confirmations: () => confirmations,
    /** Click a button on the `index`th notification, as the user would. */
    clickButton(index: number, label: string) {
      const action = notifications[index]?.actions.find((a) => a.label === label);
      if (!action) throw new Error(`no "${label}" button on notification ${index}`);
      action.run();
    },
    /** Everything written to the "TicGit" Output channel. */
    output: () => output.join(""),
    /** How many times the Output channel was revealed. */
    outputShown: () => outputShown,
    /** How many times the page asked to open the Workspace Trust manager. */
    trustManagerOpened: () => trustManagerOpened,
    /** Change `ticgit.*` settings the way the user would in the Settings UI (`undefined` resets one). */
    changeSettings(change: Record<string, unknown>) {
      settings = { ...settings, ...change };
      settingListeners.forEach((l) => l());
    },
    /** The `config` messages posted to the page, in order. */
    configMessages: () => posted.filter((m) => m.command === "config").map((m) => m.config),
    /** Drive the fake workspace trust the way VS Code would. */
    trust: { grant: trust.grant },
    /** Drive the fake Git extension the way VS Code would. */
    git: {
      openRepository: git.open,
      closeRepository: git.close,
      setEnabled: git.setEnabled,
    },
    /** The file-system watchers the host asked VS Code for, as the fake saw them. */
    watchers: {
      /** Git dirs currently watched (created and not yet disposed), in creation order. */
      active: () => watchers.filter((w) => !w.disposed).map((w) => w.dir),
      /** Every git dir a watcher was ever created on, in order. */
      created: () => watchers.map((w) => w.dir),
      /** The glob (relative to its git dir) each created watcher was given, in order. */
      patterns: () => watchers.map((w) => w.pattern),
      /** A file event under `dir`, as VS Code would deliver it (throws when nothing watches it). */
      fire(dir: string) {
        const w = watchers.find((x) => x.dir === dir && !x.disposed);
        if (!w) throw new Error(`no active watcher on ${dir}`);
        w.fire();
      },
    },
    /** The open request file of a Root's repository, as another plugin sees it. */
    openRequest: {
      /** Write the file, tell whoever watches it, then let async work settle. */
      async write(root: string, text: string) {
        requests.set(commonDir(root), text);
        [...requestListeners].filter(([, dir]) => dir === commonDir(root)).forEach(([listener]) => listener());
        await host.idle();
      },
      text: (root: string) => requests.get(commonDir(root)) ?? null,
      /** The common dirs watched now. */
      watched: () => [...requestListeners.values()],
    },
    /** The view is shown or hidden (sidebar switch, tab change), then async work settles. */
    async setVisible(visible: boolean) {
      visibilityListeners.forEach((l) => l(visible));
      await host.idle();
    },
    /** The extension shuts down. */
    dispose: () => host.dispose(),
    /** The page goes away (view disposed): the host stops talking to it. */
    detach: () => attached?.dispose(),
    /** The view is opened for the first time: VS Code hands the host its webview. */
    showView: () => void (attached ??= host.attach(webview)),
    /**
     * A second page (the editor tab) is attached to the same host, as `Open in Editor` does.
     * It behaves like the first: its own posted messages, inbound messages and lifecycle.
     */
    openPort() {
      const page = createFakePort();
      const attachedPort = host.attach(page.port);
      return {
        posted: page.posted,
        stateMessages: () => page.posted.filter((m) => m.command === "state").map((m) => m.state),
        configMessages: () => page.posted.filter((m) => m.command === "config").map((m) => m.config),
        /** Deliver a message as if this page posted it, then let async work settle. */
        async send(msg: unknown) {
          page.listeners.slice().forEach((l) => l(msg));
          await host.idle();
        },
        async setVisible(visible: boolean) {
          page.visibilityListeners.slice().forEach((l) => l(visible));
          await host.idle();
        },
        reloads: () => page.reloads(),
        /** The tab is closed: the host stops talking to it. */
        detach: () => attachedPort.dispose(),
      };
    },
    /** The extension finished activating: the first load runs and the status bar fills. */
    async start() {
      host.start();
      await host.idle();
    },
    /** Run a Command Palette command (or status bar click), then let async work settle. */
    async command(name: HostCommand) {
      await host.execute(name);
      await host.idle();
    },
    /** The status bar item's text as last shown; null = hidden. */
    statusBar: () => statusBarText,
    /** How many times the host asked VS Code to rebuild the webview page. */
    reloads: () => primary.reloads(),
    /** Let async work started outside a webview message (Git events) settle. */
    idle: () => host.idle(),
    /** Deliver a message as if the webview page posted it, then let async work settle. */
    async send(msg: unknown) {
      listeners.forEach((l) => l(msg));
      await host.idle();
    },
    stateMessages: () => posted.filter((m) => m.command === "state").map((m) => m.state),
    lastState: () => posted.filter((m) => m.command === "state").at(-1)?.state,
    /** Texts written to the clipboard, in order. */
    copied: () => copied,
  };
}

/** A fake webview: records what the host posts, lets tests deliver page messages. */
function createFakePort() {
  const posted: any[] = [];
  const listeners: Array<(msg: unknown) => void> = [];
  const visibilityListeners: Array<(visible: boolean) => void> = [];
  let reloads = 0;
  const port: WebviewPort = {
    reload: () => void reloads++,
    onDidChangeVisibility: (l) => {
      visibilityListeners.push(l);
      return { dispose: () => void visibilityListeners.splice(visibilityListeners.indexOf(l), 1) };
    },
    postMessage: (msg) => {
      posted.push(msg);
      return Promise.resolve(true);
    },
    onDidReceiveMessage: (l) => {
      listeners.push(l);
      return { dispose: () => void listeners.splice(listeners.indexOf(l), 1) };
    },
  };
  return { port, posted, listeners, visibilityListeners, reloads: () => reloads };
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
