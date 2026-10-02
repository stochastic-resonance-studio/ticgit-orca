import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTicketJson, parseTicketList } from "../src/cli/types";
import { detailMessage, stateMessage } from "../src/host/wireState";
import type { TicgitState } from "../src/service/state";

const showJson = JSON.parse(readFileSync(new URL("./fixtures/show.json", import.meta.url), "utf8"));
const withTree = {
  ...showJson,
  subissues: [
    {
      id: "aaaa0001",
      title: "Child",
      state: "in-progress",
      subissues: [{ id: "aaaa0002", title: "Grandchild", state: "new", subissues: [] }],
    },
  ],
};

describe("subissues tree (ticket `c5af65`: spec ac9315 story 7)", () => {
  it("parses a two-level tree from `ti show`", () => {
    const t = parseTicketJson(JSON.stringify(withTree));
    expect(t.subissues).toEqual([
      {
        id: "aaaa0001",
        title: "Child",
        state: "in-progress",
        subissues: [{ id: "aaaa0002", title: "Grandchild", state: "new", subissues: [] }],
      },
    ]);
  });

  it("gives [] when the field is absent or malformed, and drops malformed nodes", () => {
    expect(parseTicketJson(JSON.stringify(showJson)).subissues).toEqual([]);
    expect(parseTicketJson(JSON.stringify({ ...showJson, subissues: "nope" })).subissues).toEqual([]);
    const t = parseTicketJson(
      JSON.stringify({ ...showJson, subissues: [null, 3, { id: "x", subissues: "bad" }] }),
    );
    expect(t.subissues).toEqual([{ id: "x", title: "", state: "", subissues: [] }]);
  });

  it("is absent on list rows", () => {
    expect(parseTicketList(JSON.stringify([showJson]))[0]!.subissues).toEqual([]);
  });

  it("the detail message carries the tree, and list state does not need it", () => {
    const ticket = parseTicketJson(JSON.stringify(withTree));
    expect((detailMessage(ticket).ticket as any).subissues).toEqual(ticket.subissues);
    const list = parseTicketList(JSON.stringify([showJson]));
    const msg = stateMessage({ tickets: list, savedViews: [], roots: [] } as unknown as TicgitState);
    expect(msg.state.tickets[0]!.subissues).toEqual([]);
  });
});
