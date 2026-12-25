import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";

/** One way of putting text on the system clipboard: an executable that reads it from stdin. */
export type ClipboardCommand = { exe: string; args: string[] };

/** The tools of Linux and every other platform that ships no clipboard command of its own. */
const installedTools: ClipboardCommand[] = [
  { exe: "wl-copy", args: [] },
  { exe: "xclip", args: ["-selection", "clipboard"] },
  { exe: "xsel", args: ["--clipboard", "--input"] },
];

export function clipboardCommands(platform: NodeJS.Platform = process.platform): ClipboardCommand[] {
  if (platform === "darwin") return [{ exe: "pbcopy", args: [] }];
  if (platform === "win32") return [{ exe: "clip", args: [] }];
  return installedTools;
}

/** What to install when a copy fails, or "" where the system ships its clipboard command. */
export function clipboardInstallHint(platform: NodeJS.Platform = process.platform): string {
  return clipboardCommands(platform) === installedTools ? "Install wl-copy (Wayland), xclip or xsel." : "";
}

/**
 * Orca's plugin host starts without `WAYLAND_DISPLAY` (and `DISPLAY`) even in a Wayland session, so
 * `wl-copy` looks for the default `wayland-0` socket and cannot reach the compositor. When the variable
 * is missing, point it at the session's socket in the runtime dir, as a login shell would have it.
 */
export function clipboardEnv(
  env: NodeJS.ProcessEnv = process.env,
  list: (dir: string) => string[] = (dir) => readdirSync(dir),
): NodeJS.ProcessEnv {
  if (env.WAYLAND_DISPLAY) return env;
  const dir = env.XDG_RUNTIME_DIR || (process.getuid ? `/run/user/${process.getuid()}` : "");
  if (!dir) return env;
  try {
    const socket = list(dir)
      .filter((name) => /^wayland-\d+$/.test(name))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[0];
    return socket ? { ...env, XDG_RUNTIME_DIR: dir, WAYLAND_DISPLAY: socket } : env;
  } catch {
    return env; // no runtime dir: leave the environment as it is
  }
}

function run({ exe, args }: ClipboardCommand, text: string, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    // stdout/stderr are not piped: wl-copy, xclip and xsel fork a child that keeps serving the
    // selection and inherits any pipe, so a piped `execFile` never saw the command finish and the
    // page never got its 'copied' ack.
    const child = spawn(exe, args, { stdio: ["pipe", "ignore", "ignore"], env });
    child.once("error", reject);
    // A tool that quits before reading breaks the pipe, sometimes before its exit code is known. The
    // exit code says more, so a write error only counts when the tool then claims success.
    let unwritten: Error | undefined;
    child.stdin.once("error", (e) => (unwritten = e));
    child.once("close", (code) => {
      if (code !== 0) reject(new Error(`${exe} exited with ${code}`));
      else if (unwritten) reject(unwritten);
      else resolve();
    });
    child.stdin.end(text);
  });
}

/** Tries each command in turn; rejects naming every failure when none took the text. */
export async function writeClipboard(
  text: string,
  commands: ClipboardCommand[] = clipboardCommands(),
  env: NodeJS.ProcessEnv = clipboardEnv(),
): Promise<void> {
  const failures: string[] = [];
  for (const command of commands) {
    try {
      return await run(command, text, env);
    } catch (e) {
      failures.push(e instanceof Error ? e.message : String(e));
    }
  }
  throw new Error(`no clipboard command worked: ${failures.join("; ")}`);
}
