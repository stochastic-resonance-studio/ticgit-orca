import type { CommandResult, CommandRunner } from "../../src/cli/commandRunner";

export interface Invocation {
  exe: string;
  args: string[];
  cwd: string;
}

export type Reply = CommandResult | Error;

/** Scripted CommandRunner: records every invocation, answers from `script`. */
export class FakeCommandRunner implements CommandRunner {
  readonly invocations: Invocation[] = [];

  constructor(private script: (inv: Invocation) => Reply) {}

  async run(exe: string, args: string[], cwd: string): Promise<CommandResult> {
    const inv = { exe, args, cwd };
    this.invocations.push(inv);
    const reply = this.script(inv);
    if (reply instanceof Error) throw reply;
    return reply;
  }
}

export const ok = (stdout: string): CommandResult => ({ exitCode: 0, stdout, stderr: "" });
export const fail = (stderr: string, exitCode = 1): CommandResult => ({ exitCode, stdout: "", stderr });
