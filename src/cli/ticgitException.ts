import type { CommandResult } from "./commandRunner";

/** A `ti` invocation that ran and exited nonzero. */
export class TicgitException extends Error {
  constructor(
    readonly result: CommandResult,
    message: string,
  ) {
    super(message);
    this.name = "TicgitException";
  }
}
