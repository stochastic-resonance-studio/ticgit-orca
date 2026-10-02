import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseInbound } from "../src/host/inbound";
import { TicgitClient } from "../src/cli/ticgitClient";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok, type Invocation, type Reply } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const showJson = readFileSync(new URL("./fixtures/show.json", import.meta.url), "utf8");
const ID = "a1b2c3d4-0000-4000-8000-000000000001";
const TITLE = "Fix crash on startup"; // the fixture's title for ID

/** ti answering reads from fixtures; `del` answers `delete`. */
function tiScript(del: Reply = ok("[]")) {
  return (inv: Invocation): Reply =>
    inv.args[0] === "show" ? ok(showJson) : inv.args[0] === "list" ? ok(listJson) : inv.args[0] === "delete" ? del : ok("");
}
const writes = (h: ReturnType<typeof createHarness>) => h.runner.invocations.filter((i) => i.args[0] === "delete");

const clientWith = (stdout: string) => {
  const calls: string[][] = [];
  const client = new TicgitClient(
    { run: async (_exe, args) => (calls.push(args), { exitCode: 0, stdout, stderr: "" }) },
    () => "ti",
    "/repo",
  );
  return { client, calls };
};

// Delete a Ticket, close-guard text and --depends-on (ticket `4f1eae`).
describe("TicgitClient.deleteTickets (ticket 4f1eae)", () => {
  it("runs `ti delete -y -r --json` and returns the deleted Tickets", async () => {
    const { client, calls } = clientWith(`[${JSON.stringify({ ...JSON.parse(showJson), id: ID })}]`);

    const deleted = await client.deleteTickets([ID, "abc123"]);

    expect(calls).toEqual([["delete", "-y", "-r", "--json", ID, "abc123"]]);
    expect(deleted.map((t) => t.id)).toEqual([ID]);
  });

  it("drops -r when not recursive", async () => {
    const { client, calls } = clientWith("[]");
    await client.deleteTickets([ID], false);
    expect(calls).toEqual([["delete", "-y", "--json", ID]]);
  });

  it("treats blank output as an empty list", async () => {
    expect(await clientWith("  \n").client.deleteTickets([ID])).toEqual([]);
  });
});

describe("TicgitClient.newTicket dependsOn (ticket 4f1eae)", () => {
  const base = { title: "T", description: "", tags: [], assigned: "", parent: "" };

  it("appends --depends-on when set", async () => {
    const { client, calls } = clientWith("");
    await client.newTicket({ ...base, dependsOn: "abc123" });
    expect(calls[0]!.slice(-2)).toEqual(["--depends-on", "abc123"]);
  });

  it("omits --depends-on when absent or blank", async () => {
    const { client, calls } = clientWith("");
    await client.newTicket(base);
    await client.newTicket({ ...base, dependsOn: "" });
    expect(calls.flat()).not.toContain("--depends-on");
  });
});

describe("deleteTicket inbound message (ticket 4f1eae)", () => {
  it("needs a non-empty id", () => {
    expect(parseInbound({ command: "deleteTicket", id: ` ${ID} ` })).toEqual({ command: "deleteTicket", id: ID });
    expect(parseInbound({ command: "deleteTicket", id: "  " })).toBeNull();
    expect(parseInbound({ command: "deleteTicket" })).toBeNull();
  });
});

describe("deleting a Ticket through the webview bridge (ticket 4f1eae)", () => {
  it("confirms by title, then runs ti delete and reloads", async () => {
    const h = createHarness({ root: "/work/repo", confirmAnswer: true, script: tiScript() });
    await h.send({ command: "refresh" }); // the list is what names the Ticket
    h.runner.invocations.length = 0;

    await h.send({ command: "deleteTicket", id: ID });

    expect(h.confirmations()).toEqual([
      {
        message: `Delete “${TITLE}” and all of its sub-issues? This permanently removes the ticket from TicGit and cannot be undone.`,
        button: "Delete",
      },
    ]);
    expect(writes(h)).toEqual([{ exe: DEFAULT_TI, args: ["delete", "-y", "-r", "--json", ID], cwd: "/work/repo" }]);
    expect(h.runner.invocations.at(-1)!.args[0]).toBe("list");
  });

  it("runs nothing when the user declines", async () => {
    const h = createHarness({ confirmAnswer: false, script: tiScript() });

    await h.send({ command: "deleteTicket", id: ID });

    expect(h.confirmations()).toHaveLength(1);
    expect(h.runner.invocations).toEqual([]);
  });

  it("names an unknown id by the id itself", async () => {
    const h = createHarness({ confirmAnswer: false, script: tiScript() });

    await h.send({ command: "deleteTicket", id: "zzzzzz" });

    expect(h.confirmations()[0]!.message).toMatch(/^Delete “zzzzzz” and all of its sub-issues\?/);
  });

  it("empties the open drawer when its Ticket is gone", async () => {
    let gone = false;
    const h = createHarness({
      confirmAnswer: true,
      script: (inv) => {
        if (inv.args[0] === "delete") gone = true;
        if (inv.args[0] === "show") return gone ? fail("matches no ticket") : ok(showJson);
        return inv.args[0] === "list" ? ok(listJson) : ok("[]");
      },
    });
    await h.send({ command: "show", id: ID });

    await h.send({ command: "deleteTicket", id: ID });

    const details = h.posted.filter((m) => m.command === "detail");
    expect(details.at(-1)).toEqual({ command: "detail", ticket: null });
  });
});

describe("close guard text (ticket 4f1eae)", () => {
  it.each([
    "Error: cannot close: ticket has 2 open sub-issues (use --force)",
    "error: Cannot close: depends on open ticket abc123",
  ])("maps %j to Can't close yet", async (stderr) => {
    const h = createHarness({ script: (inv) => (inv.args[0] === "close" ? fail(stderr) : ok(listJson)) });

    await h.send({ command: "close", id: ID });

    expect(h.notifications()).toEqual([
      {
        level: "warning",
        message:
          "TicGit: Can't close yet. This ticket still has open sub-issues or dependencies. Close or resolve those first, then retry (or force-close from the CLI with `ti close --force`).",
        buttons: ["Open Output"],
      },
    ]);
  });
});
