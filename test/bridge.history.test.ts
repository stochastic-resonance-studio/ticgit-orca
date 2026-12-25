import { describe, expect, it } from "vitest";
import { TicgitClient } from "../src/cli/ticgitClient";
import { parseHistory, type HistoryEntry } from "../src/cli/types";
import { unmanaged } from "../src/cli/managedMarker";
import { TicgitService, type ServiceDeps } from "../src/service/ticgitService";
import { parseInbound } from "../src/host/inbound";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok, type Invocation, type Reply } from "./support/fakeCommandRunner";

// The `ti history --json` shape since ticgit 64dfdc7: {action, field, value, by, at} (ticket `cb9074`).
const sampleHistoryJson = JSON.stringify([
  {
    action: "commented",
    field: "comments",
    value: "(comment added)",
    by: "a@b.c",
    at: "2026-10-01T09:27:25Z",
  },
  {
    action: "set",
    field: "state",
    value: "new",
    by: "a@b.c",
    at: "2026-10-01T09:27:24Z",
  },
]);

const ID = "6c4b6d59-89d7-4830-85b5-efbf997df2ba";

function makeService(overrides: Partial<ServiceDeps> = {}) {
  const notifications = {
    show: () => {},
    confirm: async () => false,
    log: () => {},
    showOutput: () => {},
  };
  return new TicgitService({
    runner: { run: async () => ({ exitCode: 0, stdout: "", stderr: "" }) },
    binary: async () => "/opt/bin/ti",
    trusted: () => true,
    gitEnabled: () => true,
    roots: () => ["/repo"],
    initialized: async () => true,
    marker: async () => unmanaged,
    notifications,
    openSetting: () => {},
    ...overrides,
  });
}

describe("parseHistory", () => {
  it("parses valid json array into HistoryEntry objects", () => {
    const entries = parseHistory(sampleHistoryJson);
    expect(entries).toEqual([
      {
        field: "comments",
        value: "(comment added)",
        operation: "commented",
        email: "a@b.c",
        at: "2026-10-01T09:27:25Z",
      },
      {
        field: "state",
        value: "new",
        operation: "set",
        email: "a@b.c",
        at: "2026-10-01T09:27:24Z",
      },
    ]);
  });

  it("still reads the older {operation, email} shape", () => {
    const raw = JSON.stringify([
      { field: "state", value: "new", operation: "set", email: "a@b.c", at: "2026-10-01T09:27:24Z" },
    ]);
    expect(parseHistory(raw)).toEqual([
      { field: "state", value: "new", operation: "set", email: "a@b.c", at: "2026-10-01T09:27:24Z" },
    ]);
  });

  it("converts null and missing fields into empty strings", () => {
    const raw = JSON.stringify([
      {},
      { field: null, value: null, action: null, by: null, at: null },
    ]);
    const entries = parseHistory(raw);
    expect(entries).toEqual([
      { field: "", value: "", operation: "", email: "", at: "" },
      { field: "", value: "", operation: "", email: "", at: "" },
    ]);
  });

  it("throws when body is not a JSON array", () => {
    expect(() => parseHistory('{"not":"an array"}')).toThrow(
      "expected a JSON array from `ti history`",
    );
  });
});

describe("TicgitClient.history", () => {
  it("runs history with --ticket and --json and parses stdout", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: sampleHistoryJson, stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const entries = await client.history(ID);

    expect(capturedArgs).toEqual(["history", "--ticket", ID, "--json"]);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual({
      field: "comments",
      value: "(comment added)",
      operation: "commented",
      email: "a@b.c",
      at: "2026-10-01T09:27:25Z",
    });
  });
});

describe("TicgitService.run", () => {
  it("returns error when workspace is not trusted", async () => {
    const s = makeService({ trusted: () => false });
    const res = await s.run(async (c) => c.history(ID));
    expect(res).toEqual({ ok: false, error: "The workspace is not trusted." });
  });

  it("returns error when no repository is open", async () => {
    const s = makeService({ roots: () => [] });
    const res = await s.run(async (c) => c.history(ID));
    expect(res).toEqual({ ok: false, error: "No repository is open." });
  });

  it("returns error when ti binary is not found", async () => {
    const s = makeService({ binary: async () => null });
    const res = await s.run(async (c) => c.history(ID));
    expect(res).toEqual({ ok: false, error: "`ti` was not found." });
  });

  it("returns ok with value when op succeeds", async () => {
    const s = makeService({
      runner: {
        run: async () => ({ exitCode: 0, stdout: sampleHistoryJson, stderr: "" }),
      },
    });
    const res = await s.run(async (c) => c.history(ID));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value).toHaveLength(2);
      expect(res.value[0]?.field).toBe("comments");
    }

  });

  it("returns error when op throws TicgitException or Error", async () => {
    const s = makeService();
    const res = await s.run(async () => {
      throw new Error("something went wrong");
    });
    expect(res).toEqual({ ok: false, error: "something went wrong" });
  });

  it("returns error when op throws ENOENT spawn error", async () => {
    const s = makeService();
    const res = await s.run(async () => {
      const err: any = new Error("spawn ENOENT");
      err.code = "ENOENT";
      throw err;
    });
    expect(res).toEqual({ ok: false, error: "`ti` was not found." });
  });

  it("returns error when op throws non-Error", async () => {
    const s = makeService();
    const res = await s.run(async () => {
      throw "raw string error";
    });
    expect(res).toEqual({ ok: false, error: "raw string error" });
  });
});

describe("parseInbound history command", () => {
  it("parses valid history command", () => {
    expect(parseInbound({ command: "history", id: ID })).toEqual({
      command: "history",
      id: ID,
    });
  });

  it("returns null for missing or blank id", () => {
    expect(parseInbound({ command: "history" })).toBeNull();
    expect(parseInbound({ command: "history", id: "   " })).toBeNull();
  });
});

function tiScript(historyReply: Reply = ok(sampleHistoryJson)) {
  return (inv: Invocation): Reply => {
    if (inv.args[0] === "history") return historyReply;
    if (inv.args[0] === "list") return ok("[]");
    if (inv.args[0] === "views") return ok("");
    if (inv.exe === "git") return ok("me@example.com\n");
    return ok("");
  };
}

describe("history message through the webview bridge", () => {
  it("runs argv ['history', '--ticket', id, '--json'] and posts history message with entries", async () => {
    const h = createHarness({ script: tiScript(ok(sampleHistoryJson)) });

    await h.send({ command: "history", id: ID });

    const historyInvocations = h.runner.invocations.filter((i) => i.args[0] === "history");
    expect(historyInvocations).toEqual([
      { exe: DEFAULT_TI, args: ["history", "--ticket", ID, "--json"], cwd: "/repo" },
    ]);

    const historyMessages = h.posted.filter((m) => m.command === "history");
    expect(historyMessages).toEqual([
      {
        command: "history",
        id: ID,
        entries: [
          {
            field: "comments",
            value: "(comment added)",
            operation: "commented",
            email: "a@b.c",
            at: "2026-10-01T09:27:25Z",
          },
          {
            field: "state",
            value: "new",
            operation: "set",
            email: "a@b.c",
            at: "2026-10-01T09:27:24Z",
          },
        ],
        error: "",
      },
    ]);

    // Check entry keys
    expect(Object.keys((historyMessages[0] as any).entries[0])).toEqual([
      "field",
      "value",
      "operation",
      "email",
      "at",
    ]);
  });

  it("posts entries: [] and error text on failing ti history", async () => {
    const h = createHarness({ script: tiScript(fail("boom")) });

    await h.send({ command: "history", id: ID });

    const historyMessages = h.posted.filter((m) => m.command === "history");
    expect(historyMessages).toEqual([
      {
        command: "history",
        id: ID,
        entries: [],
        error: "boom",
      },
    ]);
  });

  it("posts error 'The workspace is not trusted.' and runs no ti when untrusted", async () => {
    const h = createHarness({ trusted: false, script: tiScript() });

    await h.send({ command: "history", id: ID });

    const historyInvocations = h.runner.invocations.filter((i) => i.args[0] === "history");
    expect(historyInvocations).toHaveLength(0);

    const historyMessages = h.posted.filter((m) => m.command === "history");
    expect(historyMessages).toEqual([
      {
        command: "history",
        id: ID,
        entries: [],
        error: "The workspace is not trusted.",
      },
    ]);
  });

  it("ignores message with blank id (nothing posted, nothing run)", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "history", id: "  " });

    const historyInvocations = h.runner.invocations.filter((i) => i.args[0] === "history");
    expect(historyInvocations).toHaveLength(0);

    const historyMessages = h.posted.filter((m) => m.command === "history");
    expect(historyMessages).toHaveLength(0);
  });

  it("does NOT run list again (no reload)", async () => {
    const h = createHarness({ script: tiScript() });

    const listCountBefore = h.runner.invocations.filter((i) => i.args[0] === "list").length;

    await h.send({ command: "history", id: ID });

    const listCountAfter = h.runner.invocations.filter((i) => i.args[0] === "list").length;
    expect(listCountAfter).toBe(listCountBefore);
  });
});
