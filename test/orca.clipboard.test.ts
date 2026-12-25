// The Linux clipboard tools fork a background child that keeps serving the selection.
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { clipboardEnv, writeClipboard } from "../src/orca/clipboard";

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

  it("names the exit code of a tool that quits without reading, not the broken pipe", async () => {
    const t = fakeTool("exit 1");
    // More than a pipe holds, so the write always breaks.
    await expect(writeClipboard("x".repeat(1_000_000), [{ exe: t.exe, args: [] }])).rejects.toThrow("exited with 1");
  });

  it("reaches the compositor from the plugin host's env, which has no WAYLAND_DISPLAY (wl-copy)", async () => {
    // The fake only works, like wl-copy, when it is told which Wayland socket to use.
    const t = fakeTool(`[ "$WAYLAND_DISPLAY" = wayland-1 ] || exit 1; cat > "$0.out"`);
    const hostEnv = { XDG_RUNTIME_DIR: "/run/user/1000", PATH: process.env.PATH };
    const env = clipboardEnv(hostEnv, () => ["bus", "wayland-1", "wayland-1.lock", "wayland-0.lock"]);
    await writeClipboard("hi", [{ exe: t.exe, args: [] }], env);
    expect(readFileSync(`${t.exe}.out`, "utf8")).toBe("hi");
    await expect(writeClipboard("hi", [{ exe: t.exe, args: [] }], hostEnv)).rejects.toThrow("exited with 1");
  });

  it("clipboardEnv keeps an existing WAYLAND_DISPLAY and picks the lowest socket otherwise", () => {
    const sockets = () => ["wayland-10", "wayland-2", "wayland-2.lock"];
    expect(clipboardEnv({ WAYLAND_DISPLAY: "wayland-7", XDG_RUNTIME_DIR: "/x" }, sockets).WAYLAND_DISPLAY).toBe("wayland-7");
    expect(clipboardEnv({ XDG_RUNTIME_DIR: "/x" }, sockets).WAYLAND_DISPLAY).toBe("wayland-2");
    expect(clipboardEnv({ XDG_RUNTIME_DIR: "/x" }, () => ["bus"]).WAYLAND_DISPLAY).toBeUndefined();
    expect(clipboardEnv({ XDG_RUNTIME_DIR: "/x" }, () => { throw new Error("ENOENT"); }).WAYLAND_DISPLAY).toBeUndefined();
  });
});
