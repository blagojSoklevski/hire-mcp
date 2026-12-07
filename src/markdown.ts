/** Escape HTML, then render a small Markdown subset for CV previews. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Candidate-safe Markdown → HTML. Escapes first so raw HTML in CVs cannot execute.
 * Supports: headings, paragraphs, lists, bold/italic, inline code, fenced code, links, quotes.
 */
export function renderMarkdownSafe(source: string): string {
  const escaped = escapeHtml(source ?? "");
  const fences: string[] = [];
  let text = escaped.replace(/```([\s\S]*?)```/g, (_m, code: string) => {
    const i = fences.length;
    fences.push(`<pre><code>${code.trim()}</code></pre>`);
    return `\0FENCE${i}\0`;
  });

  const lines = text.split("\n");
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";

    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (/^#{1,3} /.test(line)) {
      const level = line.match(/^#+/)?.[0].length ?? 1;
      const body = line.replace(/^#{1,3} /, "");
      out.push(`<h${level}>${inline(body)}</h${level}>`);
      i += 1;
      continue;
    }

    // escapeHtml runs first, so Markdown `>` becomes `&gt;`.
    if (/^&gt; /.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^&gt; /.test(lines[i] ?? "")) {
        quote.push((lines[i] ?? "").replace(/^&gt; /, ""));
        i += 1;
      }
      out.push(`<blockquote>${inline(quote.join(" "))}</blockquote>`);
      continue;
    }

    if (/^[-*] /.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*] /.test(lines[i] ?? "")) {
        items.push(`<li>${inline((lines[i] ?? "").replace(/^[-*] /, ""))}</li>`);
        i += 1;
      }
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    if (/^\d+\. /.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\. /.test(lines[i] ?? "")) {
        items.push(`<li>${inline((lines[i] ?? "").replace(/^\d+\. /, ""))}</li>`);
        i += 1;
      }
      out.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    if (line.includes("\0FENCE")) {
      out.push(line);
      i += 1;
      continue;
    }

    const para: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      (lines[i] ?? "").trim() &&
      !/^#{1,3} /.test(lines[i] ?? "") &&
      !/^&gt; /.test(lines[i] ?? "") &&
      !/^[-*] /.test(lines[i] ?? "") &&
      !/^\d+\. /.test(lines[i] ?? "") &&
      !(lines[i] ?? "").includes("\0FENCE")
    ) {
      para.push(lines[i] ?? "");
      i += 1;
    }
    out.push(`<p>${inline(para.join(" "))}</p>`);
  }

  return out
    .join("\n")
    .replace(/\0FENCE(\d+)\0/g, (_m, idx: string) => fences[Number(idx)] ?? "");
}

function inline(value: string): string {
  return value
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__(.+?)__/g, "<strong>$1</strong>")
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer">$1</a>',
    );
}
