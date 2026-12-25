import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The bridge is one IIFE with no exports and the repo has no jsdom: evaluate the whole script with
// a fake `orca` and the few page globals it touches (ticket `783a5e`).
const js = readFileSync(new URL("../media/orca-bridge.js", import.meta.url), "utf8");

const TIMEOUT_MS = 10_000;
const REFRESH = { command: "refresh" };

interface Chunk {
  id: number;
  i: number;
  n: number;
  part: string;
}

/** Splits `message` into `n` chunks, as `createPanelPort` does for a big one. */
function chunksOf(id: number, message: unknown, n = 3): Chunk[] {
  const text = JSON.stringify(message);
  const size = Math.ceil(text.length / n);
  return Array.from({ length: n }, (_, i) => ({ id, i, n, part: text.slice(i * size, (i + 1) * size) }));
}

function load() {
  const sent: unknown[] = [];
  const delivered: unknown[] = [];
  const handlers = new Map<string, (payload: unknown) => void>();
  const orca = {
    plugin: {
      request: (_name: string, msg: unknown) => {
        sent.push(msg);
        return Promise.resolve(null);
      },
      on: (event: string, handler: (payload: unknown) => void) => void handlers.set(event, handler),
    },
  };
  const window = {
    addEventListener: () => {},
    dispatchEvent: (e: { data: unknown }) => void delivered.push(e.data),
  };
  class MessageEvent {
    data: unknown;
    constructor(_type: string, init: { data: unknown }) {
      this.data = init.data;
    }
  }
  new Function("orca", "window", "MessageEvent", js)(orca, window, MessageEvent);
  sent.length = 0; // drop the boot `ready`
  return {
    sent,
    delivered,
    chunk: (...chunks: Chunk[]) => chunks.forEach((c) => handlers.get("ticgit.chunk")!(c)),
  };
}

describe("chunked messages in the page (ticket 783a5e)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("delivers a complete message, in any order, and cancels its timeout", () => {
    const page = load();
    const message = { command: "state", state: { tickets: ["a", "b", "c"] } };
    const [a, b, c] = chunksOf(1, message) as [Chunk, Chunk, Chunk];

    page.chunk(c, a, b);

    expect(page.delivered).toEqual([message]);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(TIMEOUT_MS * 2);
    expect(page.sent).toEqual([]);
  });

  it("asks for a refresh and frees the parts when a chunk never arrives", () => {
    const page = load();
    const [a, b, c] = chunksOf(1, { command: "state", state: {} }) as [Chunk, Chunk, Chunk];

    page.chunk(a, c);
    vi.advanceTimersByTime(TIMEOUT_MS - 1);
    expect(page.sent).toEqual([]);
    vi.advanceTimersByTime(1);

    expect(page.sent).toEqual([REFRESH]);
    expect(vi.getTimerCount()).toBe(0);
    // Were the first parts still held, the missing one would complete the message.
    page.chunk(b);
    expect(page.delivered).toEqual([]);
  });

  it("counts the timeout from the last chunk received", () => {
    const page = load();
    const message = { command: "state", state: {} };
    const [a, b, c] = chunksOf(1, message) as [Chunk, Chunk, Chunk];

    page.chunk(a);
    vi.advanceTimersByTime(TIMEOUT_MS - 1);
    page.chunk(b);
    vi.advanceTimersByTime(TIMEOUT_MS - 1);
    expect(page.sent).toEqual([]);
    page.chunk(c);

    expect(page.delivered).toEqual([message]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("times each message on its own", () => {
    const page = load();
    const message = { command: "stats", rows: [1, 2, 3] };
    const lost = chunksOf(1, { command: "state", state: {} });
    const whole = chunksOf(2, message);

    page.chunk(lost[0]!, whole[0]!, whole[1]!, whole[2]!);
    expect(page.delivered).toEqual([message]);
    vi.advanceTimersByTime(TIMEOUT_MS);

    expect(page.sent).toEqual([REFRESH]);
  });

  it("sends at most 3 refreshes in a row; a complete chunked message resets the count", () => {
    const page = load();
    let id = 0;
    const lose = () => {
      page.chunk(chunksOf(++id, { command: "state", state: {} })[0]!);
      vi.advanceTimersByTime(TIMEOUT_MS);
    };

    for (let i = 0; i < 5; i++) lose();
    expect(page.sent).toEqual([REFRESH, REFRESH, REFRESH]);
    expect(vi.getTimerCount()).toBe(0);

    page.chunk(...chunksOf(++id, { command: "state", state: {} }));
    for (let i = 0; i < 5; i++) lose();
    expect(page.sent).toHaveLength(6);
  });
});
