import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHarness } from "./support/harness";
import { ok } from "./support/fakeCommandRunner";
import type { Invocation } from "./support/fakeCommandRunner";

const listJson = readFileSync(new URL("./fixtures/list.json", import.meta.url), "utf8");
const ID = "a1b2c3d4-0000-4000-8000-000000000001";
const WARNING = 'This ticket is blocked by "Fix the login race" — move anyway?';

const script = (inv: Invocation) => ok(inv.args[0] === "list" ? listJson : "");
const writes = (h: ReturnType<typeof createHarness>) => h.runner.invocations.filter((i) => i.args[0] !== "list" && i.args[0] !== "show");

// The board's WARN policy cannot use window.confirm: a VS Code webview is
// sandboxed without allow-modals, so the call is ignored and answers false.
// The page hands the question to the host instead, on the setState message.
describe("moving a blocked card under the WARN policy (ticket 803ade)", () => {
  it("asks natively first, and moves the card once the user accepts", async () => {
    const h = createHarness({ confirmAnswer: true, script });

    await h.send({ command: "setState", id: ID, value: "review", confirm: WARNING });

    expect(h.confirmations()).toEqual([{ message: WARNING, button: "Move anyway" }]);
    expect(writes(h).map((i) => i.args)).toEqual([["state", "review", "--ticket", ID]]);
  });

  it("leaves the card where it was when the user cancels", async () => {
    const h = createHarness({ confirmAnswer: false, script });

    await h.send({ command: "setState", id: ID, value: "review", confirm: WARNING });

    expect(h.confirmations()).toHaveLength(1);
    expect(h.runner.invocations).toEqual([]);
    expect(h.notifications()).toEqual([]);
  });

  it("asks nothing when the page sends no warning", async () => {
    const h = createHarness({ confirmAnswer: false, script });

    await h.send({ command: "setState", id: ID, value: "review" });
    await h.send({ command: "setState", id: ID, value: "blocked", confirm: "  " });

    expect(h.confirmations()).toEqual([]);
    expect(writes(h).map((i) => i.args)).toEqual([
      ["state", "review", "--ticket", ID],
      ["state", "blocked", "--ticket", ID],
    ]);
  });

  it("does not ask about a move it would ignore anyway", async () => {
    const h = createHarness({ confirmAnswer: true, script });

    await h.send({ command: "setState", value: "review", confirm: WARNING });
    await h.send({ command: "setState", id: ID, value: " ", confirm: WARNING });

    expect(h.confirmations()).toEqual([]);
    expect(h.runner.invocations).toEqual([]);
  });
});
