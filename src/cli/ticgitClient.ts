import type { CommandResult, CommandRunner } from "./commandRunner";
import { TicgitException } from "./ticgitException";
import { parseTicketJson, parseTicketList, type Ticket } from "./types";

/**
 * Typed wrapper over the `ti` CLI. All process access goes through the
 * injected runner; `binary` resolves the executable lazily so a settings
 * change is picked up without rebuilding the client; `root` is the git
 * working directory `ti` runs in.
 */
export class TicgitClient {
  constructor(
    private readonly runner: CommandRunner,
    private readonly binary: () => string,
    readonly root: string,
  ) {}

  async list(): Promise<Ticket[]> {
    // `ti list` hides sub-issues by default; the webview needs them to nest the tree.
    const res = await this.exec(["list", "--all", "--subissues", "--json"]);
    return parseTicketList(res.stdout);
  }

  async show(id: string): Promise<Ticket> {
    const res = await this.exec(["show", id, "--json"]);
    return parseTicketJson(res.stdout);
  }

  async setState(id: string, state: string): Promise<void> {
    await this.exec(["state", state, "--ticket", id]);
  }

  /** Assigns `email`, or clears the assignee when it is null. */
  async assign(id: string, email: string | null): Promise<void> {
    await this.exec(email === null ? ["assign", "--clear", "--ticket", id] : ["assign", email, "--ticket", id]);
  }

  async setPoints(id: string, points: string): Promise<void> {
    await this.exec(["points", points, "--ticket", id]);
  }

  async comment(id: string, text: string): Promise<void> {
    // `--` so a comment starting with "-" is a body, not an option.
    await this.exec(["comment", "--ticket", id, "--", text]);
  }

  async checkout(id: string): Promise<void> {
    await this.exec(["checkout", id]);
  }

  /** Run `ti <args>` in the root; throw TicgitException on nonzero exit. */
  private async exec(args: string[]): Promise<CommandResult> {
    const res = await this.runner.run(this.binary(), args, this.root);
    if (res.exitCode !== 0) {
      const msg = res.stderr.trim() || res.stdout.trim() || `ti ${args.join(" ")} failed (exit ${res.exitCode})`;
      throw new TicgitException(res, msg, args);
    }
    return res;
  }
}
