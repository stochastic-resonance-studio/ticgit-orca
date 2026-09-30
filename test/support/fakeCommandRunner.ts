import type { CommandResult, CommandRunner } from "../../src/cli/commandRunner";

export interface Invocation {
  exe: string;
  args: string[];
  cwd: string;
}

export type Reply = CommandResult | Error;

/** A script may answer later, to hold a call in flight. */
export type ScriptReply = Reply | Promise<Reply>;

/**
 * The read-only probes that ride along with every load: the saved-views listing,
 * the `git config` lookups (`user.email`, the meta-remote flag), the `gh --version`
 * probe and the `git rev-parse` that locates a Root's git dir for the watcher.
 * Kept out of `invocations` so tests of other behavior see only the list and
 * write calls they assert on.
 */
const isProbe = ({ exe, args }: Invocation): boolean =>
  (exe === "git" && (args[0] === "config" || args[0] === "rev-parse")) ||
  exe === "gh" ||
  (args.length === 1 && args[0] === "views");

/** Scripted CommandRunner: records every invocation, answers from `script`. */
export class FakeCommandRunner implements CommandRunner {
  /** Every invocation, probes included, in order. */
  readonly all: Invocation[] = [];

  /** Every invocation except the ambient probes (see `isProbe`), in order. */
  get invocations(): Invocation[] {
    return this.all.filter((i) => !isProbe(i));
  }

  constructor(private script: (inv: Invocation) => ScriptReply) {}

  async run(exe: string, args: string[], cwd: string): Promise<CommandResult> {
    const inv = { exe, args, cwd };
    this.all.push(inv);
    const reply = await this.script(inv);
    if (reply instanceof Error) throw reply;
    return reply;
  }
}

export const ok = (stdout: string): CommandResult => ({ exitCode: 0, stdout, stderr: "" });
export const fail = (stderr: string, exitCode = 1): CommandResult => ({ exitCode, stdout: "", stderr });
