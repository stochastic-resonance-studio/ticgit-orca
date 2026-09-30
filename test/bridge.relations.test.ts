import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness, DEFAULT_TI } from "./support/harness";
import { fail, ok } from "./support/fakeCommandRunner";
import type { Invocation, Reply } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const showJson = readFileSync(new URL("./fixtures/show.json", import.meta.url), "utf8");
const ID = "a1b2c3d4-0000-4000-8000-000000000001";
const OTHER = "a1b2c3d4-0000-4000-8000-000000000002";

/** ti answering reads from fixtures; every other subcommand is a write handled by `write`. */
function tiScript(write: (inv: Invocation) => Reply = () => ok(""), shown: { json: string } = { json: showJson }) {
  return (inv: Invocation) => (inv.args[0] === "show" ? ok(shown.json) : inv.args[0] === "list" ? ok(listJson) : write(inv));
}

const READS = ["list", "show"];
type Harness = ReturnType<typeof createHarness>;
const writes = (h: Harness) => h.runner.invocations.filter((i) => !READS.includes(i.args[0]!));
const argvs = (h: Harness) => h.runner.invocations.map((i) => i.args);

// Managing sub-issues and Dependencies (ticket `7ec184`). Create-with-parent is covered in bridge.forms.test.ts.
describe("sub-issue and dependency writes through the webview bridge", () => {
  it.each([
    // drawer picker, drag-to-nest and the row menu all post setParent with the new parent as value
    ["setParent", { id: ID, value: OTHER }, ["subissue", OTHER, "--ticket", ID]],
    // a blank value un-parents: the drawer's unlink chip, dragging to an empty list area
    ["setParent", { id: ID, value: "" }, ["subissue", "--clear", "--ticket", ID]],
    ["setParent", { id: ID }, ["subissue", "--clear", "--ticket", ID]],
    ["setParent", { id: ID, value: "  " }, ["subissue", "--clear", "--ticket", ID]],
    ["addDep", { id: ID, value: OTHER }, ["depends", OTHER, "--ticket", ID]],
    ["removeDep", { id: ID, value: OTHER }, ["depends", OTHER, "--remove", "--ticket", ID]],
  ])("%s runs the exact ti invocation in the root", async (command, args, argv) => {
    const h = createHarness({ root: "/work/repo", script: tiScript() });

    await h.send({ command, ...args });

    expect(writes(h)).toEqual([{ exe: DEFAULT_TI, args: argv, cwd: "/work/repo" }]);
  });

  it("refreshes the list after a link change and posts the reloaded state", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "setParent", id: ID, value: OTHER });

    expect(argvs(h)).toEqual([
      ["subissue", OTHER, "--ticket", ID],
      ["list", "--all", "--subissues", "--json"],
    ]);
    expect(h.lastState().tickets.length).toBeGreaterThan(0);
  });

  it("makes links appear and disappear in the open drawer", async () => {
    const shown = { json: showJson };
    const withLinks = (dependsOn: string[], parent: string) =>
      JSON.stringify({ ...JSON.parse(showJson), depends_on: dependsOn, parent });
    shown.json = withLinks([], "");
    const h = createHarness({
      script: tiScript((inv) => {
        if (inv.args[0] === "depends") shown.json = withLinks(inv.args.includes("--remove") ? [] : [OTHER], "");
        if (inv.args[0] === "subissue") shown.json = withLinks([], inv.args.includes("--clear") ? "" : OTHER);
        return ok("");
      }, shown),
    });
    await h.send({ command: "show", id: ID });
    const drawer = () => h.posted.filter((m) => m.command === "detail").at(-1).ticket;
    expect(drawer()).toMatchObject({ dependsOn: [], parent: "" });

    await h.send({ command: "addDep", id: ID, value: OTHER });
    expect(drawer().dependsOn).toEqual([OTHER]);

    await h.send({ command: "removeDep", id: ID, value: OTHER });
    expect(drawer().dependsOn).toEqual([]);

    await h.send({ command: "setParent", id: ID, value: OTHER });
    expect(drawer().parent).toBe(OTHER);

    await h.send({ command: "setParent", id: ID, value: "" });
    expect(drawer().parent).toBe("");
  });

  it("raises no notification for a link change the UI already shows", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "setParent", id: ID, value: OTHER });
    await h.send({ command: "setParent", id: ID, value: "" });
    await h.send({ command: "addDep", id: ID, value: OTHER });
    await h.send({ command: "removeDep", id: ID, value: OTHER });

    expect(h.notifications()).toEqual([]);
  });

  it("ignores link writes with no ticket id, or a blank dependency", async () => {
    const h = createHarness({ script: tiScript() });

    await h.send({ command: "setParent", value: OTHER });
    await h.send({ command: "setParent", id: "", value: OTHER });
    await h.send({ command: "setParent", id: 7, value: OTHER });
    await h.send({ command: "addDep", value: OTHER });
    await h.send({ command: "addDep", id: ID });
    await h.send({ command: "addDep", id: ID, value: "  " });
    await h.send({ command: "removeDep", id: ID, value: "" });
    await h.send({ command: "removeDep", value: OTHER });

    expect(h.runner.invocations).toEqual([]);
    expect(h.notifications()).toEqual([]);
  });

  it("reports a refused link (for example a cycle) natively and still refreshes", async () => {
    const h = createHarness({ script: tiScript(() => fail("Error: dependency cycle detected")) });

    await h.send({ command: "addDep", id: ID, value: OTHER });

    expect(h.notifications()).toEqual([
      { level: "error", message: "TicGit: Command didn't complete. Error: dependency cycle detected", buttons: ["Open Output"] },
    ]);
    expect(argvs(h).map((a) => a[0])).toEqual(["depends", "list"]);
  });
});
