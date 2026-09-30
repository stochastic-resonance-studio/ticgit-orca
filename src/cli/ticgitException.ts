import type { CommandResult } from "./commandRunner";

/** A `ti` invocation that ran and exited nonzero. */
export class TicgitException extends Error {
  constructor(
    readonly result: CommandResult,
    message: string,
    /** The `ti` arguments that failed. */
    readonly args: readonly string[] = [],
  ) {
    super(message);
    this.name = "TicgitException";
  }
}
