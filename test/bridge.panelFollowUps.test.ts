import { afterEach, describe, expect, it } from "vitest";
import { parseHistory } from "../src/cli/types";
import { createHarness } from "./support/harness";
import { ok, type Invocation, type Reply } from "./support/fakeCommandRunner";

const script = (inv: Invocation): Reply => (inv.args[0] === "review" && inv.args.includes("--json") ? ok("[]") : ok(""));
const tiCalls = (h: ReturnType<typeof createHarness>, cmd: string) => h.runner.invocations.filter((i) => i.args[0] === cmd).map((i) => i.args);

describe("writeups panel keeps the include-closed toggle across writes", () => {
  it("answers every write with the list the page is showing", async () => {
    const h = createHarness({ script });

    await h.send({ command: "writeupNew", title: "W", body: "", tags: [], all: true });
    await h.send({ command: "writeupClose", id: "55e37a", all: true });
    await h.send({ command: "writeupLink", writeup: "55e37a", ticket: "123456", all: true });
    await h.send({ command: "writeupUnlink", writeup: "55e37a", ticket: "123456", all: true });
    await h.send({ command: "writeupPromote", id: "55e37a", all: true });

    const lists = tiCalls(h, "writeup").filter((a) => a[1] === "list");
    expect(lists).toHaveLength(5);
    for (const a of lists) expect(a).toEqual(["writeup", "list", "--all"]);
  });

  it("shows a closed writeup with --all, for show and for edit", async () => {
    const h = createHarness({ script });

    await h.send({ command: "writeupShow", id: "55e37a", all: true });
    await h.send({ command: "writeupEdit", id: "55e37a", body: "v2", all: true });

    const shows = tiCalls(h, "writeup").filter((a) => a[1] === "show");
    expect(shows).toEqual([
      ["writeup", "show", "55e37a", "--all"],
      ["writeup", "show", "55e37a", "--all"],
    ]);
  });

  it("without the toggle, nothing adds --all", async () => {
    const h = createHarness({ script });

    await h.send({ command: "writeupClose", id: "55e37a", all: false });
    await h.send({ command: "writeupShow", id: "55e37a" });

    expect(tiCalls(h, "writeup").filter((a) => a[1] !== "close")).toEqual([
      ["writeup", "list"],
      ["writeup", "show", "55e37a"],
    ]);
  });
});

describe("reviews panel keeps the include-closed toggle after reviewNew", () => {
  it("lists with --all when the page asked for closed ones", async () => {
    const h = createHarness({ script });

    await h.send({ command: "reviewNew", ticket: null, title: null, reviewers: [], all: true });

    const list = tiCalls(h, "review").find((a) => a[1] === "list");
    expect(list).toContain("--all");
  });
});

describe("copyId acknowledgement", () => {
  it("posts copied once the clipboard took the id", async () => {
    const h = createHarness({ script });

    await h.send({ command: "copyId", text: "abc" });

    expect(h.posted.filter((m) => m.command === "copied")).toEqual([{ command: "copied", id: "abc" }]);
  });

  it("posts no confirmation and shows an error when the clipboard rejects", async () => {
    const h = createHarness({ script, clipboardFails: true });

    await h.send({ command: "copyId", text: "abc" });

    expect(h.posted.filter((m) => m.command === "copied")).toEqual([]);
    expect(h.notifications()).toMatchObject([{ level: "error", message: expect.stringContaining("copy") }]);
  });
});

describe("copy failure text", () => {
  const platform = process.platform;
  const onPlatform = (value: NodeJS.Platform) => Object.defineProperty(process, "platform", { value });
  afterEach(() => void onPlatform(platform));

  const failureText = async (message: Record<string, unknown>) => {
    const h = createHarness({ script, clipboardFails: true });
    await h.send({ command: "copyId", ...message });
    return h.notifications().map((n) => n.message);
  };
  const idText = "Could not copy the Ticket id to the clipboard.";
  const titleText = "Could not copy the Ticket title to the clipboard.";
  const tools = " Install wl-copy (Wayland), xclip or xsel.";

  // FreeBSD stands for the other platforms that get the Linux tools.
  it.each(["linux", "freebsd"] as const)("names what was being copied, and the tools to install, on %s", async (value) => {
    onPlatform(value);

    expect(await failureText({ text: "abc", kind: "id" })).toEqual([idText + tools]);
    expect(await failureText({ text: "Fix login", kind: "title" })).toEqual([titleText + tools]);
  });

  it.each(["darwin", "win32"] as const)("names no tools on %s", async (value) => {
    onPlatform(value);

    expect(await failureText({ text: "abc", kind: "id" })).toEqual([idText]);
    expect(await failureText({ text: "Fix login", kind: "title" })).toEqual([titleText]);
  });

  it("takes a missing or unknown `kind` as an id copy", async () => {
    onPlatform("darwin");

    expect(await failureText({ text: "abc" })).toEqual([idText]);
    expect(await failureText({ text: "abc", kind: "milestone" })).toEqual([idText]);
  });
});

describe("history order", () => {
  it("lists newest first even when ti returns oldest first", () => {
    const entry = (at: string) => ({ field: "state", value: "x", operation: "set", email: "a@b.c", at });
    const out = parseHistory(JSON.stringify([entry("2026-10-01T09:00:00Z"), entry("2026-10-01T11:00:00Z"), entry("2026-10-01T10:00:00Z")]));

    expect(out.map((e) => e.at)).toEqual(["2026-10-01T11:00:00Z", "2026-10-01T10:00:00Z", "2026-10-01T09:00:00Z"]);
  });
});
