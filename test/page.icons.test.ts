import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Static checks over the page text: the repo has no jsdom, so the sprite, the `ic()` helper and
// every button template are read as source (ticket `909ec8`; stories 18 and 19 of its spec, ticket `ac9315`).
const read = (f: string) => readFileSync(new URL(`../media/${f}`, import.meta.url), "utf8");
const html = read("ticgit.body.html");
const js = read("ticgit.js");
const css = read("ticgit.css");

const sprite = html.slice(html.indexOf('<svg class="icon-defs"'), html.indexOf("</svg>\n  <div"));
const symbols = [...sprite.matchAll(/<symbol id="ic-([a-z]+)"/g)].map((m) => m[1]!);

/** Every `<button ...>...</button>` in a source text, templates included. */
const buttons = (src: string) => [...src.matchAll(/<button\b[^]*?<\/button>/g)].map((m) => m[0]);

/** What a reader gets from a button: aria-label, else visible text, else title. */
function hasName(b: string): boolean {
  if (/aria-label="[^"]+"/.test(b)) return true;
  if (/\btitle="[^"]+"/.test(b)) return true;
  const text = b.replace(/<svg[^]*?<\/svg>/g, "").replace(/<[^>]*>/g, "").replace(/<\/?button.*/, "");
  return /[^\s'+]/.test(text.replace(/^[^>]*>/, ""));
}

describe("page icon sprite (ticket 909ec8: stories 18 and 19)", () => {
  it("defines every symbol the ticket lists, once each", () => {
    const wanted = "all open close list board columns epic mine new add remove filter next refresh more kebab save trash stats writeups reviews users sync push import edit checkout comment priority points move link show promote init subtree parent blocked assignee lock".split(" ");
    for (const n of wanted) expect(symbols.filter((s) => s === n), n).toHaveLength(1);
    expect(symbols).toHaveLength(wanted.length);
  });

  it("hides the sprite and paints icons from the theme colour", () => {
    expect(sprite).toContain('aria-hidden="true"');
    expect(css).toMatch(/\.icon-defs \{[^}]*width: 0/);
    for (const m of sprite.matchAll(/<symbol [^>]*>/g)) expect(m[0]).toMatch(/currentColor/);
  });

  it("references only defined symbols, with every icon aria-hidden", () => {
    for (const m of html.matchAll(/<svg class="ic"([^>]*)><use href="#ic-([a-z]+)">/g)) {
      expect(m[1]).toContain('aria-hidden="true"');
      expect(symbols).toContain(m[2]);
    }
    expect(js).toContain(`'<svg class="ic" aria-hidden="true"><use href="#ic-' + n + '"></use></svg>'`);
    for (const m of js.matchAll(/\bic\('([a-z]+)'\)/g)) expect(symbols, m[1]).toContain(m[1]);
  });

  it("keeps no hand-drawn relation SVG beside the sprite", () => {
    expect(js).not.toContain('class="ricon"');
  });

  it("leaves no button without an accessible name", () => {
    for (const b of [...buttons(html), ...buttons(js)]) expect(hasName(b), b).toBe(true);
  });

  it("keeps the native title tooltips and does not port the JS ones", () => {
    expect(html.match(/<button[^>]*\btitle="/g)!.length).toBeGreaterThan(40);
    expect(js).not.toMatch(/showTip|hideTip/);
  });

  it("gives the segmented toggles icon plus label", () => {
    for (const label of ["All", "Open", "Closed", "List", "Board", "Columns", "Group by epic"]) {
      expect(html, label).toMatch(new RegExp(`</svg>${label}</button>`));
    }
  });
});
