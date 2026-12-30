import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The page is one IIFE with no exports; the Markdown renderer sits between two marker comments
// so it can be evaluated on its own (ticket `c5af65`).
const js = readFileSync(new URL("../media/ticgit.js", import.meta.url), "utf8");
const block = js.split("// --- markdown:begin ---")[1]?.split("// --- markdown:end ---")[0] ?? "";
const { mdish, mdInline, esc } = new Function(`${block}\nreturn { mdish, mdInline, esc };`)() as {
  mdish: (s: string) => string;
  mdInline: (s: string) => string;
  esc: (s: string) => string;
};

describe("page Markdown descriptions (ticket c5af65: stories 11 to 13)", () => {
  it("finds the renderer block", () => {
    expect(block).not.toBe("");
  });

  it("escapes HTML and attribute-breaking text", () => {
    const html = mdish('<script>alert(1)</script> <img src=x "onerror=y">');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&quot;onerror=y&quot;");
  });

  it("renders a link styled with no href, url escaped in the title", () => {
    const html = mdInline('[docs](https://x.test/a?b=1&c="2")');
    expect(html).toContain('<a class="md-link" title="https://x.test/a?b=1&amp;c=&quot;2&quot;">docs</a>');
    expect(html).not.toContain("href");
    expect(mdish("[x](javascript:alert(1))")).not.toContain("href");
  });

  it("does not read emphasis markers inside a link url", () => {
    const html = mdInline("[a](https://x.test/a_b_c) and [**b**](https://x.test/*d*)");
    expect(html).toContain('<a class="md-link" title="https://x.test/a_b_c">a</a>');
    expect(html).toContain('<a class="md-link" title="https://x.test/*d*"><strong>b</strong></a>');
    expect(html).not.toContain("<em>");
  });

  it("keeps backticks inside bold and does not format inside code spans", () => {
    expect(mdInline("**use `ti show`**")).toBe("<strong>use <code>ti show</code></strong>");
    expect(mdInline("`a *b* c`")).toBe("<code>a *b* c</code>");
  });

  it("renders italic and strikethrough", () => {
    expect(mdInline("*a* ~~b~~")).toBe("<em>a</em> <del>b</del>");
  });

  it("keeps newlines in a fenced block and escapes its content", () => {
    const html = mdish("```ts\nline1\n  <b>line2</b>\n```");
    expect(html).toBe('<pre class="md-pre"><code>line1\n  &lt;b&gt;line2&lt;/b&gt;</code></pre>');
  });

  it("renders headings two levels down, capped at h6, hr, lists and soft breaks", () => {
    expect(mdish("# T")).toBe('<h3 class="md-h">T</h3>');
    expect(mdish("###### T")).toBe('<h6 class="md-h">T</h6>');
    expect(mdish("---")).toBe('<hr class="md-hr">');
    expect(mdish("- a\n- b")).toBe("<ul><li>a</li><li>b</li></ul>");
    expect(mdish("1. a\n2. b")).toBe("<ol><li>a</li><li>b</li></ol>");
    expect(mdish("one\ntwo")).toBe("<p>one<br>two</p>");
  });

  it("renders nested blockquotes holding lists", () => {
    const html = mdish("> intro\n> - a\n> - b\n>\n> > deep\n> > - c");
    expect(html).toContain('<blockquote class="md-quote"><p>intro</p><ul><li>a</li><li>b</li></ul>');
    expect(html).toContain('<blockquote class="md-quote"><p>deep</p><ul><li>c</li></ul></blockquote></blockquote>');
  });

  it("esc is the page escaper", () => {
    expect(esc('<&>"')).toBe("&lt;&amp;&gt;&quot;");
  });
});

describe("page Markdown comments (ticket a883f8)", () => {
  type Comment = { author?: string; text?: string };
  const commentHtml = (c: Comment): string =>
    (new Function(`${block}\nreturn commentHtml;`)() as (c: Comment) => string)(c);

  it("formats bold text and code spans, and leaves the author line as it was", () => {
    expect(commentHtml({ author: "ada@x.test", text: "**done**, see `ti show`" })).toBe(
      '<div class="cmt"><div class="h"><b>ada@x.test</b></div>' +
        '<div class="b desc"><p><strong>done</strong>, see <code>ti show</code></p></div></div>',
    );
  });

  it("formats a list, a fenced code block and a heading as a description does", () => {
    const text = "# Result\n- **one**\n- `two`\n\n```ts\nconst a = 1;\n  a < 2;\n```";
    const html = commentHtml({ author: "ada", text });
    expect(html).toContain('<h3 class="md-h">Result</h3>');
    expect(html).toContain("<ul><li><strong>one</strong></li><li><code>two</code></li></ul>");
    expect(html).toContain('<pre class="md-pre"><code>const a = 1;\n  a &lt; 2;</code></pre>');
    expect(html).toContain(mdish(text));
  });

  it("shows HTML in the text and in the author as text", () => {
    const html = commentHtml({ author: "<i>eve</i>", text: '<img src=x onerror="alert(1)">\n\n`<b>x</b>`' });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<i>");
    expect(html).not.toContain("<b>x");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).toContain("<code>&lt;b&gt;x&lt;/b&gt;</code>");
    expect(html).toContain("<b>&lt;i&gt;eve&lt;/i&gt;</b>");
  });

  it("keeps the line breaks of plain lines", () => {
    expect(commentHtml({ author: "ada", text: "one\ntwo\n\nthree" })).toContain("<p>one<br>two</p><p>three</p>");
  });

  it("renders a comment with no author or text as empty", () => {
    expect(commentHtml({})).toBe('<div class="cmt"><div class="h"><b></b></div><div class="b desc"></div></div>');
  });
});
