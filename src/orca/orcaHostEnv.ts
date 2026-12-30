import { watch } from "node:fs";
import { access, constants, readFile, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join, matchesGlob } from "node:path";
import type { OrcaWorkerApi } from "orca/worker";
import type { SystemProbe } from "../cli/binaryLocator";
import { RealCommandRunner } from "../cli/commandRunner";
import { isInitialized } from "../cli/initialized";
import { readMarker } from "../cli/managedMarker";
import { gitDir } from "../host/gitMetaWatch";
import type { HostEnv, Notifications, OpenRequestFile } from "../host/hostEnv";
import type { WebviewPort } from "../host/webviewPort";
import { writeClipboard } from "./clipboard";

/** The status bar item declared in orca-plugin.json. */
const STATUS_ITEM = "ticgit";
/** Orca posts carry at most 256 KiB; UTF-16 units × 3 bytes stays under it. */
const CHUNK = 60_000;

type Listener = () => void;
const emitter = () => {
  const listeners = new Set<Listener>();
  return {
    fire: () => listeners.forEach((l) => l()),
    on: (l: Listener) => (listeners.add(l), { dispose: () => void listeners.delete(l) }),
  };
};

/**
 * The page side of the bridge: `ticgit.in` requests from media/orca-bridge.js in, `ticgit.out`
 * posts back. Handlers are registered at once (the worker starts on the panel's first request),
 * and messages that arrive before the host attaches wait in a queue so the first `ready` is
 * never lost. Also carries the in-page confirm dialog, the only modal an Orca frame can show.
 */
export function createPanelPort(orca: OrcaWorkerApi) {
  const listeners = new Set<(m: unknown) => void>();
  const queued: unknown[] = [];
  const confirms = new Map<number, (yes: boolean) => void>();
  let seq = 0;

  const post = (message: unknown) => {
    const text = JSON.stringify(message);
    if (text.length <= CHUNK) return orca.panels.post("ticgit.out", JSON.parse(text));
    const id = ++seq;
    const n = Math.ceil(text.length / CHUNK);
    for (let i = 0; i < n; i++) orca.panels.post("ticgit.chunk", { id, i, n, part: text.slice(i * CHUNK, (i + 1) * CHUNK) });
  };

  orca.panels.handle("ticgit.in", (input) => {
    // A (re)loaded page has no dialog open: answer the questions it can no longer show.
    if ((input as { command?: unknown } | null)?.command === "ready") settleConfirms(false);
    if (listeners.size === 0) queued.push(input);
    else listeners.forEach((l) => l(input));
    return null;
  });
  orca.panels.handle("ticgit.confirmed", (input) => {
    const { id, yes } = input as { id: number; yes: boolean };
    confirms.get(id)?.(yes === true);
    confirms.delete(id);
    return null;
  });
  const settleConfirms = (yes: boolean) => {
    confirms.forEach((resolve) => resolve(yes));
    confirms.clear();
  };

  const port: WebviewPort = {
    postMessage(message) {
      try {
        post(message);
        return Promise.resolve(true);
      } catch (e) {
        orca.log(`post failed: ${e instanceof Error ? e.message : String(e)}`);
        return Promise.resolve(false);
      }
    },
    onDidReceiveMessage(listener) {
      listeners.add(listener);
      queued.splice(0).forEach(listener);
      return { dispose: () => void listeners.delete(listener) };
    },
    reload: () => post({ command: "__reload" }),
  };
  return {
    port,
    confirm(message: string, acceptLabel: string): Promise<boolean> {
      const id = ++seq;
      return new Promise((resolve) => {
        confirms.set(id, resolve);
        post({ command: "__confirm", id, message, acceptLabel });
      });
    },
  };
}

/** The `HostEnv` over Orca's worker API: what `vscodeHostEnv.ts` was for VS Code. */
export async function createOrcaHostEnv(orca: OrcaWorkerApi, panel: ReturnType<typeof createPanelPort>): Promise<HostEnv> {
  const [git, config] = await Promise.all([createGitRoots(orca), createConfig(orca)]);
  return {
    git,
    // Orca asks the user to approve the plugin before its worker runs: that is the trust gate.
    trust: { trusted: () => true, onDidGrant: () => ({ dispose() {} }) },
    manageTrust: () => {},
    openSetting: (id) => notify(orca, `Set "${id.replace(/^ticgit\./, "")}" in Orca Settings → Plugins → TicGit UI.`),
    statusBar: {
      show: (text) =>
        void orca.host
          .call("statusBar.update", text === null ? { id: STATUS_ITEM, visible: false } : { id: STATUS_ITEM, text, visible: true })
          .catch(() => {}),
    },
    notifications: createNotifications(orca, panel),
    config,
    watchGitDir,
    openRequestFile,
    initialized: isInitialized,
    marker: readMarker,
    system: createSystemProbe(),
    clipboard: {
      writeText: (text) =>
        writeClipboard(text).catch((e) => {
          orca.log(`clipboard: ${e instanceof Error ? e.message : String(e)}`);
          throw e;
        }),
    },
  };
}

const notify = (orca: OrcaWorkerApi, body: string) =>
  void orca.host.call("notifications.show", { title: "TicGit", body }).catch(() => {});

/**
 * Orca notifications have no buttons and there is no Output channel: actions are dropped and `ti`
 * stderr goes to the plugin log (`orca plugin logs`).
 * shortcut: notification actions ("Open Output", "Open Settings") are not offered; add an in-page toast if they are missed.
 */
function createNotifications(orca: OrcaWorkerApi, panel: ReturnType<typeof createPanelPort>): Notifications {
  return {
    show: ({ message }) => notify(orca, message.replace(/^TicGit: /, "")),
    confirm: (message, acceptLabel) => panel.confirm(message, acceptLabel),
    log: (text) => orca.log(text.trimEnd()),
    showOutput: () => notify(orca, "Full ti output is in the plugin log: run `orca plugin logs`."),
  };
}

/**
 * The Root is the focused Orca workspace's folder. `workspace.changed` fires on focus moves and on
 * terminal changes; listeners hear only a change of folder.
 * shortcut: local workspaces only (ti runs on this machine); SSH/runtime workspaces show no Root.
 */
async function createGitRoots(orca: OrcaWorkerApi): Promise<HostEnv["git"]> {
  const changed = emitter();
  let root: string | null = null;
  const resolve = async (ctx: { workspaceId?: string; branch: string; displayName: string } | null) => {
    let next: string | null = null;
    if (ctx) {
      const { workspaces } = await orca.host.call("workspace.list", {});
      const ws =
        workspaces.find((w) => w.id === ctx.workspaceId) ??
        workspaces.find((w) => w.name === ctx.displayName && w.branch === ctx.branch);
      if (ws && (ws.hostId === null || ws.hostId === "local")) next = ws.path;
    }
    if (next !== root) {
      root = next;
      changed.fire();
    }
  };
  let work: Promise<void> = resolve(await orca.host.call("workspace.readContext", {}));
  await work;
  orca.events.on("workspace.changed", ({ context }) => {
    // In order, so a slow lookup never overwrites a newer focus.
    work = work.then(() => resolve(context)).catch((e) => orca.log(`workspace lookup failed: ${e}`));
  });
  return { enabled: () => true, roots: () => (root ? [root] : []), onDidChange: changed.on };
}

/** Settings declared in orca-plugin.json, read once and re-read on every change. */
async function createConfig(orca: OrcaWorkerApi): Promise<HostEnv["config"]> {
  const changed = emitter();
  let values: Record<string, unknown> = await orca.settings.get();
  orca.settings.onDidChange(async () => {
    values = await orca.settings.get();
    changed.fire();
  });
  return {
    binaryPath: () => (typeof values.binaryPath === "string" ? values.binaryPath : ""),
    ui: () => Object.fromEntries(Object.entries(values).filter(([key]) => key !== "binaryPath")),
    onDidChange: changed.on,
  };
}

/** One recursive watcher on a git dir; `pattern` is a glob relative to `dir`. */
function watchGitDir(dir: string, pattern: string, onEvent: () => void): { dispose(): void } {
  try {
    const watcher = watch(dir, { recursive: true }, (_event, file) => {
      if (file && matchesGlob(file.split("\\").join("/"), pattern)) onEvent();
    });
    watcher.on("error", () => watcher.close()); // the git dir went away; the next Roots change re-watches
    return { dispose: () => watcher.close() };
  } catch {
    return { dispose() {} }; // no such dir: the view still refreshes on focus
  }
}

/**
 * The open request file over `node:fs`. Two flat watchers, not a recursive one on the git dir, which
 * would cover every folder under `objects/`; the outer one is for a `ticgit-ui` folder made later.
 */
export async function openRequestFile(root: string): Promise<OpenRequestFile | null> {
  const commonDir = await gitDir(new RealCommandRunner(), root);
  if (commonDir === null) return null;
  const dir = join(commonDir, "ticgit-ui");
  const path = join(dir, "open.json");
  const read = () => readFile(path, "utf8").catch(() => null);
  return {
    read,
    async remove(text) {
      if ((await read()) === text) await rm(path, { force: true }).catch(() => {});
    },
    watch(onEvent) {
      const watchInner = () => watchFlat(dir, "open.json", onEvent);
      let inner = watchInner();
      const outer = watchFlat(commonDir, "ticgit-ui", () => {
        inner.dispose();
        inner = watchInner();
        onEvent(); // the file may have come with the folder, before the watcher
      });
      return {
        dispose() {
          outer.dispose();
          inner.dispose();
        },
      };
    },
  };
}

/** Watches one entry of a folder; does nothing when the folder is missing. */
function watchFlat(dir: string, name: string, onEvent: () => void): { dispose(): void } {
  try {
    const watcher = watch(dir, (_event, file) => {
      if (file === null || file === name) onEvent();
    });
    watcher.on("error", () => watcher.close());
    return { dispose: () => watcher.close() };
  } catch {
    return { dispose() {} };
  }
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
