import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The page is one IIFE with no exports and the repo has no jsdom; the quick-action block sits
// between two marker comments and is evaluated with stubbed collaborators (ticket `01eea3`).
const js = readFileSync(new URL("../media/ticgit.js", import.meta.url), "utf8");
const block = js.split("// --- quick-actions:begin ---")[1]?.split("// --- quick-actions:end ---")[0] ?? "";

type Handler = (e: { stopPropagation: () => void }) => void;
interface FakeEl {
  cls: string;
  value: string;
  onclick?: Handler;
  listeners: Record<string, Handler>;
  addEventListener(type: string, fn: Handler): void;
  getAttribute(name: string): string | null;
}

const fakeEl = (cls: string, attrs: Record<string, string> = {}): FakeEl => {
  const listeners: Record<string, Handler> = {};
  return { cls, value: "", listeners, addEventListener: (t, fn) => (listeners[t] = fn), getAttribute: (n) => attrs[n] ?? null };
};

/** Just enough DOM for the popover: `innerHTML` is scanned for the elements the handlers need. */
function fakeDocument() {
  const made: { innerHTML: string; kids: Record<string, FakeEl[]> }[] = [];
  return {
    made,
    createElement() {
      const pop = {
        className: "",
        kids: {} as Record<string, FakeEl[]>,
        _html: "",
        set innerHTML(h: string) {
          this._html = h;
          for (const cls of ["pop-preset", "pop-clear", "pop-input", "pop-ok"]) {
            const found = [...h.matchAll(new RegExp(`<(?:button|input) class="([^"]*\\b${cls}\\b[^"]*)"([^>]*)>`, "g"))];
            this.kids[cls] = found.map((m) => fakeEl(m[1]!, { "data-v": /data-v="([^"]*)"/.exec(m[2]!)?.[1] ?? "" }));
          }
        },
        get innerHTML() {
          return this._html;
        },
        querySelectorAll(sel: string) {
          return this.kids[sel.slice(1)] ?? [];
        },
        querySelector(sel: string) {
          return this.kids[sel.slice(1)]?.[0] ?? null;
        },
      };
      made.push(pop);
      return pop;
    },
  };
}

function load() {
  const posted: Record<string, unknown>[] = [];
  const opened: string[] = [];
  const document = fakeDocument();
  const placed: unknown[] = [];
  const api = new Function(
    "esc", "ic", "initials", "post", "togglePop", "closePop", "placePop", "document",
    "openAssignPopover", "openPointsPopover", "openMovePopover",
    `${block}\nreturn { rowChipsHtml, priChipHtml, openPriorityPopover, wireRowChips };`,
  )(
    (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!),
    (n: string) => `<svg class="ic" aria-hidden="true"><use href="#ic-${n}"></use></svg>`,
    (s: string) => s.slice(0, 2).toUpperCase(),
    (m: Record<string, unknown>) => posted.push(m),
    () => false,
    () => {},
    (pop: unknown) => placed.push(pop),
    document,
    () => opened.push("assign"),
    () => opened.push("points"),
    () => opened.push("move"),
  ) as {
    rowChipsHtml: (t: object) => string;
    priChipHtml: (cls: string, t: object) => string;
    openPriorityPopover: (card: FakeEl, anchor: FakeEl) => void;
    wireRowChips: (li: unknown) => void;
  };
  return { api, posted, opened, document, placed };
}

describe("page inline quick-actions (ticket `01eea3`: spec ac9315 stories 14 to 17)", () => {
  it("finds the quick-action block", () => {
    expect(block).not.toBe("");
  });

  it("renders every row chip as a labelled button the row bail-out covers", () => {
    const { api } = load();
    const html = api.rowChipsHtml({ priority: "2", assigned: "ann@x.test", points: "5" });
    for (const act of ["pri", "assign", "points", "move"]) expect(html).toContain(`data-act="${act}"`);
    expect(html.match(/<button type="button"/g)).toHaveLength(4);
    expect(html).not.toContain("<span");
    for (const label of ["Set priority", "Set assignee", "Set points", "Change status"]) expect(html).toContain(`aria-label="${label}"`);
    expect(html).toContain("P2</button>");
    expect(html).toContain("AN</button>");
    expect(html).toContain("5</button>");
  });

  it("shows the empty chips as P·, ·, – and a none class", () => {
    const { api } = load();
    const html = api.rowChipsHtml({});
    expect(html).toContain('class="pri none"');
    expect(html).toContain("P·</button>");
    expect(html).toContain('class="who none"');
    expect(html).toContain("–</button>");
  });

  it("renders the board card priority chip as a button", () => {
    const { api } = load();
    expect(api.priChipHtml("bcard-pri", { priority: "1" })).toBe(
      '<button type="button" class="bcard-pri" data-act="pri" aria-label="Set priority" title="Set priority">' +
        '<svg class="ic" aria-hidden="true"><use href="#ic-priority"></use></svg>P1</button>',
    );
    expect(api.priChipHtml("bcard-pri", {})).toContain('class="bcard-pri none"');
  });

  it("wires each row chip to its popover without selecting the row", () => {
    const { api, opened } = load();
    const chips: Record<string, FakeEl> = {};
    for (const act of ["pri", "assign", "points", "move"]) chips[act] = fakeEl(act);
    const li = { getAttribute: () => "abc", querySelector: (sel: string) => chips[/data-act="(\w+)"/.exec(sel)![1]!] ?? null };

    api.wireRowChips(li);

    const stopped: string[] = [];
    for (const act of ["assign", "points", "move"]) chips[act]!.onclick!({ stopPropagation: () => stopped.push(act) });
    expect(opened).toEqual(["assign", "points", "move"]);
    expect(stopped).toEqual(["assign", "points", "move"]);
    let priStopped = false;
    chips.pri!.onclick!({ stopPropagation: () => (priStopped = true) });
    expect(priStopped).toBe(true);
  });

  it("posts the preset, free-input and Clear priority values", () => {
    const { api, posted, document, placed } = load();
    const card = fakeEl("card", { "data-id": "abc" });
    api.openPriorityPopover(card, fakeEl("anchor"));

    const pop = document.made[0]!;
    expect(placed).toHaveLength(1);
    expect(pop.kids["pop-preset"]!.map((b) => b.getAttribute("data-v"))).toEqual(["1", "2", "3"]);
    const stop = { stopPropagation: () => {} };
    pop.kids["pop-preset"]![1]!.listeners.click!(stop);
    pop.kids["pop-clear"]![0]!.listeners.click!(stop);

    expect(posted).toEqual([
      { command: "setPriority", id: "abc", value: "2" },
      { command: "setPriority", id: "abc", value: "" },
    ]);
  });

  it("posts the free-input value, and a blank Set clears", () => {
    const { api, posted, document } = load();
    api.openPriorityPopover(fakeEl("card", { "data-id": "abc" }), fakeEl("anchor"));
    const pop = document.made[0]!;
    const input = pop.kids["pop-input"]![0]!;
    const stop = { stopPropagation: () => {} };

    input.value = " 7 ";
    pop.kids["pop-ok"]![0]!.listeners.click!(stop);
    input.value = "  ";
    pop.kids["pop-ok"]![0]!.listeners.click!(stop);

    expect(posted).toEqual([
      { command: "setPriority", id: "abc", value: "7" },
      { command: "setPriority", id: "abc", value: "" },
    ]);
  });
});
