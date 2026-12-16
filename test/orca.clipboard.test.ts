// The Linux clipboard tools fork a background child that keeps serving the selection.
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { writeClipboard } from "../src/orca/clipboard";

function fakeTool(body: string) {
  const dir = mkdtempSync(join(tmpdir(), "clip-"));
  const exe = join(dir, "fake-copy");
  writeFileSync(exe, `#!/bin/sh\n${body}\n`);
  chmodSync(exe, 0o755);
  return { exe, out: join(dir, "out") };
}

describe("writeClipboard", () => {
  it("settles even when the tool leaves a background child holding its stdio (wl-copy)", async () => {
    const t = fakeTool(`cat > "${"$0"}.out"; (sleep 5 &) ; exit 0`);
    await expect(writeClipboard("hello", [{ exe: t.exe, args: [] }])).resolves.toBeUndefined();
    expect(readFileSync(`${t.exe}.out`, "utf8")).toBe("hello");
  }, 3000);

  it("falls back to the next tool when the first is missing or fails", async () => {
    const ok = fakeTool(`cat > "$0.out"`);
    await writeClipboard("x", [
      { exe: "/nonexistent/tool", args: [] },
      { exe: "/bin/false", args: [] },
      { exe: ok.exe, args: [] },
    ]);
    expect(readFileSync(`${ok.exe}.out`, "utf8")).toBe("x");
  });

  it("rejects when every tool fails", async () => {
    await expect(writeClipboard("x", [{ exe: "/bin/false", args: [] }])).rejects.toThrow();
  });
});
