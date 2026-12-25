// ticket `b31e9a`
import { describe, expect, it } from "vitest";
import { createHarness } from "./support/harness";
import { ok } from "./support/fakeCommandRunner";
import type { Invocation, Reply } from "./support/fakeCommandRunner";

function script() {
  return (_inv: Invocation): Reply => ok("");
}

describe("copyId through the webview bridge", () => {
  it("copies full ticket id to the clipboard", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "copyId", text: "a1b2c3d4-0000-4000-8000-000000000001" });

    expect(h.copied()).toEqual(["a1b2c3d4-0000-4000-8000-000000000001"]);
  });

  it("copies a title sent as the thing to copy", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "copyId", text: "Fix login", kind: "title" });

    expect(h.copied()).toEqual(["Fix login"]);
  });

  it("trims the id before copying", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "copyId", text: "  abc  " });

    expect(h.copied()).toEqual(["abc"]);
  });

  it("copies nothing on blank or missing id and runs no ti commands", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "copyId", text: "" });
    await h.send({ command: "copyId", text: "   " });
    await h.send({ command: "copyId" });

    expect(h.copied()).toEqual([]);
    expect(h.runner.invocations).toEqual([]);
  });

  it("does not trigger a reload", async () => {
    const h = createHarness({ script: script() });

    await h.send({ command: "copyId", text: "a1b2c3d4-0000-4000-8000-000000000001" });

    expect(h.runner.invocations).toEqual([]);
  });
});
