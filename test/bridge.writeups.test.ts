import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TicgitClient } from "../src/cli/ticgitClient";
import { parseInbound } from "../src/host/inbound";
import { writeupMessage } from "../src/host/wireState";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok, type Invocation, type Reply } from "./support/fakeCommandRunner";

describe("TicgitClient writeup methods", () => {
  it("writeupList(false) runs ['writeup', 'list']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "55e37a open - 1 v0 W1\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const res = await client.writeupList();
    expect(capturedArgs).toEqual(["writeup", "list"]);
    expect(res).toBe("55e37a open - 1 v0 W1\n");
  });

  it("writeupList(true) runs ['writeup', 'list', '--all']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "55e37a closed - 1 v0 W1\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const res = await client.writeupList(true);
    expect(capturedArgs).toEqual(["writeup", "list", "--all"]);
    expect(res).toBe("55e37a closed - 1 v0 W1\n");
  });

  it("writeupShow(id, false) runs ['writeup', 'show', id]", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "# Writeup: W1\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const res = await client.writeupShow("55e37a");
    expect(capturedArgs).toEqual(["writeup", "show", "55e37a"]);
    expect(res).toBe("# Writeup: W1\n");
  });

  it("writeupShow(id, true) runs ['writeup', 'show', id, '--all']", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "# Writeup: W1 (all)\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    const res = await client.writeupShow("55e37a", true);
    expect(capturedArgs).toEqual(["writeup", "show", "55e37a", "--all"]);
    expect(res).toBe("# Writeup: W1 (all)\n");
  });

  it("writeupNew without body runs ['writeup', 'new', '--title', title] and no --file", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Created writeup 55e37a (W1)\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.writeupNew("W1");
    expect(capturedArgs).toEqual(["writeup", "new", "--title", "W1"]);
  });

  it("writeupNew with blank body does not pass --file", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Created writeup 55e37a (W1)\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.writeupNew("W1", "   ");
    expect(capturedArgs).toEqual(["writeup", "new", "--title", "W1"]);
  });

  it("writeupNew with body and tags writes body to temp file and deletes it afterwards", async () => {
    let capturedArgs: string[] = [];
    let fileContentAtCallTime: string | null = null;
    let filePathAtCallTime: string | null = null;

    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          const fileIndex = args.indexOf("--file");
          if (fileIndex !== -1 && fileIndex + 1 < args.length) {
            const path = args[fileIndex + 1]!;
            filePathAtCallTime = path;
            fileContentAtCallTime = readFileSync(path, "utf8");
          }
          return { exitCode: 0, stdout: "Created writeup 55e37a (W1)\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.writeupNew("W1", "Hello writeup world", ["arch", "notes"]);
    expect(capturedArgs).toEqual([
      "writeup",
      "new",
      "--title",
      "W1",
      "--file",
      filePathAtCallTime!,
      "--tags",
      "arch,notes",
    ]);
    expect(fileContentAtCallTime).toBe("Hello writeup world");
    expect(filePathAtCallTime).not.toBeNull();
    expect(existsSync(filePathAtCallTime!)).toBe(false);
  });

  it("writeupEdit writes body to temp file and runs ['writeup', 'edit', id, '--file', <path>]", async () => {
    let capturedArgs: string[] = [];
    let fileContentAtCallTime: string | null = null;
    let filePathAtCallTime: string | null = null;

    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          const fileIndex = args.indexOf("--file");
          if (fileIndex !== -1 && fileIndex + 1 < args.length) {
            const path = args[fileIndex + 1]!;
            filePathAtCallTime = path;
            fileContentAtCallTime = readFileSync(path, "utf8");
          }
          return { exitCode: 0, stdout: "Added version to 55e37a\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.writeupEdit("55e37a", "Version 2 notes");
    expect(capturedArgs).toEqual(["writeup", "edit", "55e37a", "--file", filePathAtCallTime!]);
    expect(fileContentAtCallTime).toBe("Version 2 notes");
    expect(filePathAtCallTime).not.toBeNull();
    expect(existsSync(filePathAtCallTime!)).toBe(false);
  });

  it("writeupPromote(id) runs ['writeup', 'promote', id]", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Promoted 55e37a\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.writeupPromote("55e37a");
    expect(capturedArgs).toEqual(["writeup", "promote", "55e37a"]);
  });

  it("writeupClose(id) runs ['writeup', 'close', id]", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Closed 55e37a\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.writeupClose("55e37a");
    expect(capturedArgs).toEqual(["writeup", "close", "55e37a"]);
  });

  it("writeupLink(writeup, ticket) runs ['writeup', 'link', writeup, ticket]", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Linked 55e37a to ticket 123456\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.writeupLink("55e37a", "123456");
    expect(capturedArgs).toEqual(["writeup", "link", "55e37a", "123456"]);
  });

  it("writeupUnlink(writeup, ticket) runs ['writeup', 'unlink', writeup, ticket]", async () => {
    let capturedArgs: string[] = [];
    const client = new TicgitClient(
      {
        run: async (_exe, args) => {
          capturedArgs = args;
          return { exitCode: 0, stdout: "Unlinked 55e37a from ticket 123456\n", stderr: "" };
        },
      },
      () => "ti",
      "/repo",
    );

    await client.writeupUnlink("55e37a", "123456");
    expect(capturedArgs).toEqual(["writeup", "unlink", "55e37a", "123456"]);
  });
});

describe("parseInbound writeup commands", () => {
  it("parses writeupList command with all boolean", () => {
    expect(parseInbound({ command: "writeupList" })).toEqual({ command: "writeupList", all: false });
    expect(parseInbound({ command: "writeupList", all: false })).toEqual({ command: "writeupList", all: false });
    expect(parseInbound({ command: "writeupList", all: "false" })).toEqual({ command: "writeupList", all: false });
    expect(parseInbound({ command: "writeupList", all: true })).toEqual({ command: "writeupList", all: true });
    expect(parseInbound({ command: "writeupList", all: "true" })).toEqual({ command: "writeupList", all: true });
  });

  it("parses writeupShow command with id", () => {
    expect(parseInbound({ command: "writeupShow", id: " 55e37a " })).toEqual({ command: "writeupShow",
      all: false, id: "55e37a" });
    expect(parseInbound({ command: "writeupShow", id: "" })).toBeNull();
    expect(parseInbound({ command: "writeupShow", id: "   " })).toBeNull();
    expect(parseInbound({ command: "writeupShow" })).toBeNull();
  });

  it("parses writeupNew command with title, body, and tags", () => {
    expect(
      parseInbound({
        command: "writeupNew",
        title: "  My Title  ",
        body: "line 1\nline 2",
        tags: "tag1, tag2, tag3",
      }),
    ).toEqual({
      command: "writeupNew",
      all: false,
      title: "My Title",
      body: "line 1\nline 2",
      tags: ["tag1", "tag2", "tag3"],
    });

    expect(
      parseInbound({
        command: "writeupNew",
        title: "My Title",
      }),
    ).toEqual({
      command: "writeupNew",
      all: false,
      title: "My Title",
      body: "",
      tags: [],
    });
  });

  it("drops writeupNew command with blank title", () => {
    expect(parseInbound({ command: "writeupNew", title: "" })).toBeNull();
    expect(parseInbound({ command: "writeupNew", title: "   " })).toBeNull();
    expect(parseInbound({ command: "writeupNew" })).toBeNull();
  });

  it("parses writeupEdit command with id and non-blank body", () => {
    expect(parseInbound({ command: "writeupEdit", id: " 55e37a ", body: "  new version text  " })).toEqual({
      command: "writeupEdit",
      all: false,
      id: "55e37a",
      body: "  new version text  ",
    });
  });

  it("drops writeupEdit command with blank id or blank body", () => {
    expect(parseInbound({ command: "writeupEdit", id: "", body: "text" })).toBeNull();
    expect(parseInbound({ command: "writeupEdit", id: "   ", body: "text" })).toBeNull();
    expect(parseInbound({ command: "writeupEdit", id: "55e37a", body: "" })).toBeNull();
    expect(parseInbound({ command: "writeupEdit", id: "55e37a", body: "   " })).toBeNull();
    expect(parseInbound({ command: "writeupEdit", id: "55e37a" })).toBeNull();
  });

  it("parses writeupPromote and writeupClose commands", () => {
    expect(parseInbound({ command: "writeupPromote", id: " 55e37a " })).toEqual({
      command: "writeupPromote",
      all: false,
      id: "55e37a",
    });
    expect(parseInbound({ command: "writeupPromote", id: "" })).toBeNull();

    expect(parseInbound({ command: "writeupClose", id: " 55e37a " })).toEqual({
      command: "writeupClose",
      all: false,
      id: "55e37a",
    });
    expect(parseInbound({ command: "writeupClose", id: "" })).toBeNull();
  });

  it("parses writeupLink and writeupUnlink commands", () => {
    expect(parseInbound({ command: "writeupLink", writeup: "  55e37a  ", ticket: "  123456  " })).toEqual({
      command: "writeupLink",
      all: false,
      writeup: "55e37a",
      ticket: "123456",
    });
    expect(parseInbound({ command: "writeupLink", writeup: "", ticket: "123456" })).toBeNull();
    expect(parseInbound({ command: "writeupLink", writeup: "55e37a", ticket: "" })).toBeNull();

    expect(parseInbound({ command: "writeupUnlink", writeup: "  55e37a  ", ticket: "  123456  " })).toEqual({
      command: "writeupUnlink",
      all: false,
      writeup: "55e37a",
      ticket: "123456",
    });
    expect(parseInbound({ command: "writeupUnlink", writeup: "", ticket: "123456" })).toBeNull();
    expect(parseInbound({ command: "writeupUnlink", writeup: "55e37a", ticket: "" })).toBeNull();
  });
});

describe("writeupMessage helper", () => {
  it("formats successful RunResult with text and empty error", () => {
    expect(writeupMessage("list", { ok: true, value: "writeup list output" })).toEqual({
      command: "writeupText",
      kind: "list",
      text: "writeup list output",
      error: "",
    });

    expect(writeupMessage("show", { ok: true, value: "# Writeup W1" })).toEqual({
      command: "writeupText",
      kind: "show",
      text: "# Writeup W1",
      error: "",
    });
  });

  it("formats failed RunResult with empty text and error message", () => {
    expect(writeupMessage("list", { ok: false, error: "failed list" })).toEqual({
      command: "writeupText",
      kind: "list",
      text: "",
      error: "failed list",
    });

    expect(writeupMessage("show", { ok: false, error: "failed show" })).toEqual({
      command: "writeupText",
      kind: "show",
      text: "",
      error: "failed show",
    });
  });
});

describe("writeups messages through webview bridge", () => {
  const sampleList = "55e37a open   -   1      v0 W1\n";
  const sampleShow = "# Writeup: W1\n- Id: 55e37a\n";

  function writeupScript(options?: {
    listReply?: Reply;
    showReply?: Reply;
    newReply?: Reply;
    editReply?: Reply;
    promoteReply?: Reply;
    closeReply?: Reply;
    linkReply?: Reply;
    unlinkReply?: Reply;
  }) {
    const listReply = options?.listReply ?? ok(sampleList);
    const showReply = options?.showReply ?? ok(sampleShow);
    const newReply = options?.newReply ?? ok("Created writeup 55e37a (W1)\n");
    const editReply = options?.editReply ?? ok("Added version\n");
    const promoteReply = options?.promoteReply ?? ok("Promoted 55e37a\n");
    const closeReply = options?.closeReply ?? ok("Closed 55e37a\n");
    const linkReply = options?.linkReply ?? ok("Linked\n");
    const unlinkReply = options?.unlinkReply ?? ok("Unlinked\n");

    return (inv: Invocation): Reply => {
      if (inv.args[0] === "writeup") {
        if (inv.args[1] === "list") return listReply;
        if (inv.args[1] === "show") return showReply;
        if (inv.args[1] === "new") return newReply;
        if (inv.args[1] === "edit") return editReply;
        if (inv.args[1] === "promote") return promoteReply;
        if (inv.args[1] === "close") return closeReply;
        if (inv.args[1] === "link") return linkReply;
        if (inv.args[1] === "unlink") return unlinkReply;
      }
      if (inv.args[0] === "list") return ok("[]");
      if (inv.args[0] === "views") return ok("");
      if (inv.exe === "git") return ok("me@example.com\n");
      return ok("");
    };
  }

  it("writeupList posts writeupText kind list", async () => {
    const h = createHarness({ script: writeupScript() });

    await h.send({ command: "writeupList", all: false });

    const writeupInvocations = h.runner.invocations.filter((i) => i.args[0] === "writeup");
    expect(writeupInvocations).toEqual([
      { exe: DEFAULT_TI, args: ["writeup", "list"], cwd: "/repo" },
    ]);

    const msgs = h.posted.filter((m) => m.command === "writeupText");
    expect(msgs).toEqual([
      { command: "writeupText", kind: "list", text: sampleList, error: "" },
    ]);
  });

  it("writeupList with all adds --all", async () => {
    const h = createHarness({ script: writeupScript() });

    await h.send({ command: "writeupList", all: true });

    const writeupInvocations = h.runner.invocations.filter((i) => i.args[0] === "writeup");
    expect(writeupInvocations).toEqual([
      { exe: DEFAULT_TI, args: ["writeup", "list", "--all"], cwd: "/repo" },
    ]);
  });

  it("writeupShow posts writeupText kind show", async () => {
    const h = createHarness({ script: writeupScript() });

    await h.send({ command: "writeupShow", id: "55e37a" });

    const writeupInvocations = h.runner.invocations.filter((i) => i.args[0] === "writeup");
    expect(writeupInvocations).toEqual([
      { exe: DEFAULT_TI, args: ["writeup", "show", "55e37a"], cwd: "/repo" },
    ]);

    const msgs = h.posted.filter((m) => m.command === "writeupText");
    expect(msgs).toEqual([
      { command: "writeupText", kind: "show", text: sampleShow, error: "" },
    ]);
  });

  it("writeupNew runs writeup new then writeup list and posts kind list", async () => {
    const h = createHarness({ script: writeupScript() });

    await h.send({ command: "writeupNew", title: "W1", body: "my body", tags: ["t1"] });

    const writeupInvocations = h.runner.invocations.filter((i) => i.args[0] === "writeup");
    expect(writeupInvocations.length).toBe(2);
    expect(writeupInvocations[0]?.args.slice(0, 3)).toEqual(["writeup", "new", "--title"]);
    expect(writeupInvocations[0]?.args[3]).toBe("W1");
    expect(writeupInvocations[0]?.args).toContain("--file");
    expect(writeupInvocations[0]?.args).toContain("--tags");
    expect(writeupInvocations[1]?.args).toEqual(["writeup", "list"]);

    const msgs = h.posted.filter((m) => m.command === "writeupText");
    expect(msgs).toEqual([
      { command: "writeupText", kind: "list", text: sampleList, error: "" },
    ]);
  });

  it("writeupEdit runs writeup edit then writeup show and posts kind show", async () => {
    const h = createHarness({ script: writeupScript() });

    await h.send({ command: "writeupEdit", id: "55e37a", body: "new version" });

    const writeupInvocations = h.runner.invocations.filter((i) => i.args[0] === "writeup");
    expect(writeupInvocations.length).toBe(2);
    expect(writeupInvocations[0]?.args.slice(0, 3)).toEqual(["writeup", "edit", "55e37a"]);
    expect(writeupInvocations[0]?.args[3]).toBe("--file");
    expect(writeupInvocations[1]?.args).toEqual(["writeup", "show", "55e37a"]);

    const msgs = h.posted.filter((m) => m.command === "writeupText");
    expect(msgs).toEqual([
      { command: "writeupText", kind: "show", text: sampleShow, error: "" },
    ]);
  });

  it("writeupPromote runs writeup promote, writeup list, AND refreshes ticket list before posting", async () => {
    const h = createHarness({ script: writeupScript() });

    await h.send({ command: "writeupPromote", id: "55e37a" });

    const writeupInvocations = h.runner.invocations.filter((i) => i.args[0] === "writeup");
    expect(writeupInvocations.map((i) => i.args)).toEqual([
      ["writeup", "promote", "55e37a"],
      ["writeup", "list"],
    ]);

    // ticket list reload was also triggered:
    const listInvocations = h.runner.invocations.filter(
      (i) => i.args[0] === "list" && i.args.includes("--all") && i.args.includes("--subissues"),
    );
    expect(listInvocations.length).toBeGreaterThan(0);

    const msgs = h.posted.filter((m) => m.command === "writeupText");
    expect(msgs).toEqual([
      { command: "writeupText", kind: "list", text: sampleList, error: "" },
    ]);
  });

  it("writeupClose runs writeup close then writeup list", async () => {
    const h = createHarness({ script: writeupScript() });

    await h.send({ command: "writeupClose", id: "55e37a" });

    const writeupInvocations = h.runner.invocations.filter((i) => i.args[0] === "writeup");
    expect(writeupInvocations.map((i) => i.args)).toEqual([
      ["writeup", "close", "55e37a"],
      ["writeup", "list"],
    ]);

    const msgs = h.posted.filter((m) => m.command === "writeupText");
    expect(msgs).toEqual([
      { command: "writeupText", kind: "list", text: sampleList, error: "" },
    ]);
  });

  it("writeupLink runs writeup link then writeup list", async () => {
    const h = createHarness({ script: writeupScript() });

    await h.send({ command: "writeupLink", writeup: "55e37a", ticket: "123456" });

    const writeupInvocations = h.runner.invocations.filter((i) => i.args[0] === "writeup");
    expect(writeupInvocations.map((i) => i.args)).toEqual([
      ["writeup", "link", "55e37a", "123456"],
      ["writeup", "list"],
    ]);

    const msgs = h.posted.filter((m) => m.command === "writeupText");
    expect(msgs).toEqual([
      { command: "writeupText", kind: "list", text: sampleList, error: "" },
    ]);
  });

  it("writeupUnlink runs writeup unlink then writeup list", async () => {
    const h = createHarness({ script: writeupScript() });

    await h.send({ command: "writeupUnlink", writeup: "55e37a", ticket: "123456" });

    const writeupInvocations = h.runner.invocations.filter((i) => i.args[0] === "writeup");
    expect(writeupInvocations.map((i) => i.args)).toEqual([
      ["writeup", "unlink", "55e37a", "123456"],
      ["writeup", "list"],
    ]);

    const msgs = h.posted.filter((m) => m.command === "writeupText");
    expect(msgs).toEqual([
      { command: "writeupText", kind: "list", text: sampleList, error: "" },
    ]);
  });

  it("failing write posts error and runs no re-read", async () => {
    const h = createHarness({
      script: writeupScript({
        closeReply: fail("failed to close writeup"),
      }),
    });

    await h.send({ command: "writeupClose", id: "55e37a" });

    const writeupInvocations = h.runner.invocations.filter((i) => i.args[0] === "writeup");
    expect(writeupInvocations.map((i) => i.args)).toEqual([
      ["writeup", "close", "55e37a"],
    ]);

    const msgs = h.posted.filter((m) => m.command === "writeupText");
    expect(msgs).toEqual([
      { command: "writeupText", kind: "list", text: "", error: "failed to close writeup" },
    ]);
  });

  it("invalid messages are ignored: nothing run, nothing posted", async () => {
    const h = createHarness({ script: writeupScript() });

    await h.send({ command: "writeupNew", title: "   " });
    await h.send({ command: "writeupShow", id: "   " });
    await h.send({ command: "writeupLink", writeup: "55e37a", ticket: "" });

    const writeupInvocations = h.runner.invocations.filter((i) => i.args[0] === "writeup");
    expect(writeupInvocations).toEqual([]);
    const msgs = h.posted.filter((m) => m.command === "writeupText");
    expect(msgs).toEqual([]);
  });

  it("except promote, writeup commands do not run ticket list reload", async () => {
    const h = createHarness({ script: writeupScript() });

    await h.send({ command: "writeupList", all: false });
    await h.send({ command: "writeupShow", id: "55e37a" });
    await h.send({ command: "writeupNew", title: "W1", body: "b" });
    await h.send({ command: "writeupEdit", id: "55e37a", body: "b" });
    await h.send({ command: "writeupClose", id: "55e37a" });
    await h.send({ command: "writeupLink", writeup: "55e37a", ticket: "t1" });
    await h.send({ command: "writeupUnlink", writeup: "55e37a", ticket: "t1" });

    const ticketListInvocations = h.runner.invocations.filter(
      (i) => i.args[0] === "list" && i.args.includes("--all") && i.args.includes("--subissues"),
    );
    expect(ticketListInvocations).toEqual([]);
  });
});
