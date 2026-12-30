import { resolve } from "node:path";
import type { CommandRunner } from "../cli/commandRunner";
import type { TicgitService } from "../service/ticgitService";
import type { HostEnv } from "./hostEnv";
import { resolveWatchGitMeta } from "./uiConfig";

/** Quiet time after the last file event before the view reloads (a `ti` write touches many files). */
export const REFRESH_DEBOUNCE_MS = 400;

/**
 * What under a Root's git common dir holds ticket data, as a glob relative to it. Evidence from real `ti`
 * 0.3.1 in a temp repo: a local write (`new`, `comment`, `state`, `tag`) changes only `git-meta.sqlite`;
 * `push` and `sync` also move `refs/meta/**`; `packed-refs` is where those refs land after a gc. A bare `*`
 * would also match `index`, `HEAD` and `*.lock`, so routine git activity would trigger `ti list` reloads.
 *
 * Not `git-meta.sqlite-wal` and `-shm`: in WAL mode every `ti` command, reads included, creates and
 * deletes them. The reload's own `ti list` then fired the watcher, which reloaded again, so the view
 * refreshed in a loop and flooded the panel with posts (Orca drops them past 200 per 10 s). A write
 * still shows as a change to `git-meta.sqlite` itself, when the WAL is checkpointed on close.
 */
export const GIT_META_WATCH_GLOB = "{git-meta.sqlite,refs/meta/**,packed-refs}";

export interface GitMetaWatchDeps {
  runner: CommandRunner;
  env: HostEnv;
  service: TicgitService;
  /** Registers async work so the host can report when it has settled (tests). */
  onWork: (p: Promise<unknown>) => void;
}

/** One file-system watcher per Root, live only while the active Root is resolved and the setting is on. */
interface Armed {
  /** False once the Root was disarmed: a late git answer must not create a watcher. */
  live: boolean;
  /** Null until the git dir is known, and for good when git could not locate it. */
  watcher: { dispose(): void } | null;
}

/**
 * Live refresh (ticket `e05235`; stories 33 to 35 of the spec, ticket `6a9245`): watches every
 * Root's git dir for the files ticket data lives in (`GIT_META_WATCH_GLOB`) and reloads the view, debounced, when
 * one of them changes, e.g. `ti` run in a terminal or a pull. Call `sync()` whenever
 * state or settings may have changed; it arms and disposes watchers to match.
 *
 * Nothing is armed before the service has resolved an active Root: that ordering is
 * the fix for the JetBrains startup race, where the watcher read a still-null Root.
 */
export function createGitMetaWatch(deps: GitMetaWatchDeps) {
  const { env, service } = deps;
  const armed = new Map<string, Armed>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let timerRoot: string | null = null;
  let disposed = false;

  const cancelTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    timerRoot = null;
  };

  const disarm = (root: string) => {
    const entry = armed.get(root);
    if (!entry) return;
    entry.live = false;
    entry.watcher?.dispose();
    armed.delete(root);
    if (timerRoot === root) cancelTimer();
  };

  const onEvent = (root: string) => {
    // Only the active Root's Tickets are on screen; another Root reloads when selected.
    if (root !== service.state.activeRoot) return;
    cancelTimer();
    timerRoot = root;
    timer = setTimeout(() => {
      const fired = timerRoot;
      cancelTimer();
      if (fired !== null && armed.get(fired)?.live) deps.onWork(service.refresh());
    }, REFRESH_DEBOUNCE_MS);
  };

  const arm = async (root: string, entry: Armed) => {
    const dir = await gitDir(deps.runner, root);
    if (dir === null || !entry.live || disposed) return;
    try {
      entry.watcher = env.watchGitDir(dir, GIT_META_WATCH_GLOB, () => onEvent(root));
    } catch {
      // The view still refreshes on focus.
    }
  };

  return {
    sync() {
      if (disposed) return;
      const { activeRoot, untrusted, roots } = service.state;
      const wanted =
        activeRoot !== null && !untrusted && resolveWatchGitMeta(env.config.ui()) ? new Set(roots) : new Set<string>();
      for (const root of [...armed.keys()]) if (!wanted.has(root)) disarm(root);
      for (const root of wanted) {
        if (armed.has(root)) continue;
        const entry: Armed = { live: true, watcher: null };
        armed.set(root, entry);
        deps.onWork(arm(root, entry));
      }
    },
    dispose() {
      disposed = true;
      for (const root of [...armed.keys()]) disarm(root);
      cancelTimer();
    },
  };
}

/**
 * The directory that holds a Root's refs: `git rev-parse --git-dir --git-common-dir`,
 * resolved against the Root because git prints relative paths. The common dir is the
 * one to watch, since a linked worktree's own git dir has no `refs/meta` (refs are
 * shared); for a plain repository and a submodule the two are the same. Null when git
 * cannot say (not a repository, `git` missing).
 */
export async function gitDir(runner: CommandRunner, root: string): Promise<string | null> {
  try {
    const { exitCode, stdout } = await runner.run("git", ["rev-parse", "--git-dir", "--git-common-dir"], root);
    if (exitCode !== 0) return null;
    const lines = stdout.split(/\r?\n/).filter((l) => l.trim() !== "");
    const dir = lines[1] ?? lines[0];
    return dir === undefined ? null : resolve(root, dir.trim());
  } catch {
    return null;
  }
}
