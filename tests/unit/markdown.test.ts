import { describe, expect, it } from "vitest";
import { escapeHtml, renderMarkdownSafe } from "../../src/markdown.js";

describe("markdown", () => {
  it("escapes HTML entities", () => {
    expect(escapeHtml(`<script>alert("x")</script> & more`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; more",
    );
  });

  it("renders a small Markdown subset after escaping raw HTML", () => {
    const html = renderMarkdownSafe(
      [
        "# Hello",
        "",
        "This is **bold** and *italic* with `code`.",
        "",
        "- one",
        "- two",
        "",
        "1. first",
        "2. second",
        "",
        "> quoted",
        "",
        "[site](https://example.com)",
        "",
        "```",
        "const x = 1",
        "```",
        "",
        '<img src=x onerror="alert(1)">',
      ].join("\n"),
    );

    expect(html).toContain("<h1>Hello</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>italic</em>");
    expect(html).toContain("<code>code</code>");
    expect(html).toContain("<ul><li>one</li><li>two</li></ul>");
    expect(html).toContain("<ol><li>first</li><li>second</li></ol>");
    expect(html).toContain("<blockquote>quoted</blockquote>");
    expect(html).toContain(
      '<a href="https://example.com" target="_blank" rel="noreferrer">site</a>',
    );
    expect(html).toContain("<pre><code>const x = 1</code></pre>");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
  });

  it("rejects non-http(s) link schemes", () => {
    const html = renderMarkdownSafe("[x](javascript:alert(1))");
    expect(html).not.toContain("<a ");
    expect(html).toContain("[x](javascript:alert(1))");
  });
});
