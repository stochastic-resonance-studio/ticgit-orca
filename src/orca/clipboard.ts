import { spawn } from "node:child_process";

/** One way of putting text on the system clipboard: an executable that reads it from stdin. */
export type ClipboardCommand = { exe: string; args: string[] };

export function clipboardCommands(platform: NodeJS.Platform = process.platform): ClipboardCommand[] {
  if (platform === "darwin") return [{ exe: "pbcopy", args: [] }];
  if (platform === "win32") return [{ exe: "clip", args: [] }];
  return [
    { exe: "wl-copy", args: [] },
    { exe: "xclip", args: ["-selection", "clipboard"] },
    { exe: "xsel", args: ["--clipboard", "--input"] },
  ];
}

function run({ exe, args }: ClipboardCommand, text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // stdout/stderr are not piped: wl-copy, xclip and xsel fork a child that keeps serving the
    // selection and inherits any pipe, so a piped `execFile` never saw the command finish and the
    // page never got its 'copied' ack.
    const child = spawn(exe, args, { stdio: ["pipe", "ignore", "ignore"] });
    child.once("error", reject);
    child.once("close", (code) => (code === 0 ? resolve() : reject(new Error(`${exe} exited with ${code}`))));
    child.stdin.once("error", reject);
    child.stdin.end(text);
  });
}

/** Tries each command in turn; rejects with the last failure when none took the text. */
export async function writeClipboard(text: string, commands: ClipboardCommand[] = clipboardCommands()): Promise<void> {
  let last: unknown = new Error("no clipboard command");
  for (const command of commands) {
    try {
      return await run(command, text);
    } catch (e) {
      last = e;
    }
  }
  throw last;
}
