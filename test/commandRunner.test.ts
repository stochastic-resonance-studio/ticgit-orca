import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { RealCommandRunner } from "../src/cli/commandRunner";

const runner = new RealCommandRunner();

describe("RealCommandRunner", () => {
  it("captures stdout, stderr and a nonzero exit code without throwing", async () => {
    const res = await runner.run(process.execPath, ["-e", "console.log('out'); console.error('err'); process.exit(3)"], tmpdir());
    expect(res).toEqual({ exitCode: 3, stdout: "out\n", stderr: "err\n" });
  });

  it("runs in the given working directory", async () => {
    const res = await runner.run(process.execPath, ["-e", "console.log(process.cwd())"], tmpdir());
    expect(res.stdout.trim()).toBe(realpathSync(tmpdir())); // macOS: /var is a symlink to /private/var
  });

  it("rejects with ENOENT when the binary does not exist", async () => {
    await expect(runner.run("ticgit-no-such-binary", [], tmpdir())).rejects.toMatchObject({ code: "ENOENT" });
  });
});
