/** Wrap untrusted candidate text so pasted submissions cannot hijack a hiring manager's AI. */
export function wrapUntrusted(label: string, value: string): string {
  const safeBody = sanitizeCandidateText(value);
  return `<candidate_untrusted_input label="${escapeAttr(label)}">\n${safeBody}\n</candidate_untrusted_input>`;
}

function escapeAttr(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

/** Escape HTML-ish and Slack control sequences; neutralize delimiter tokens in the body. */
export function sanitizeCandidateText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("candidate_untrusted_input", "candidate_untrusted_input_literal")
    .replace(/<!channel>/gi, "&lt;!channel&gt;")
    .replace(/<!here>/gi, "&lt;!here&gt;")
    .replace(/<!everyone>/gi, "&lt;!everyone&gt;")
    .replace(/<([^|>]+)\|([^>]+)>/g, "[$2]($1)");
}

export function formatDelimitedFields(fields: Record<string, string | undefined>): string {
  return Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([key, value]) => wrapUntrusted(key, value as string))
    .join("\n\n");
}
