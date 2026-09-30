import { execFile } from "node:child_process";

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/**
 * Process seam. Resolves for any exit code; rejects only when the process
 * cannot be spawned (e.g. `code === "ENOENT"` for a missing binary).
 */
export interface CommandRunner {
  run(exe: string, args: string[], cwd: string): Promise<CommandResult>;
}

const MAX_BUFFER = 64 * 1024 * 1024;

export class RealCommandRunner implements CommandRunner {
  run(exe: string, args: string[], cwd: string): Promise<CommandResult> {
    return new Promise((resolve, reject) => {
      execFile(exe, args, { cwd, encoding: "utf8", maxBuffer: MAX_BUFFER, windowsHide: true }, (err, stdout, stderr) => {
        if (!err) return resolve({ exitCode: 0, stdout, stderr });
        // execFile sets a numeric `code` for a nonzero exit and a string
        // (ENOENT, EACCES, ...) when the process never started.
        if (typeof err.code === "number") return resolve({ exitCode: err.code, stdout, stderr });
        reject(err);
      });
    });
  }
}
