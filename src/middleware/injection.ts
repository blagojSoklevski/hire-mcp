/** Wrap untrusted candidate text so pasted submissions cannot hijack a hiring manager's AI. */
export function wrapUntrusted(label: string, value: string): string {
  return `<candidate_untrusted_input label="${escapeAttr(label)}">\n${value}\n</candidate_untrusted_input>`;
}

function escapeAttr(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

export function formatDelimitedFields(fields: Record<string, string | undefined>): string {
  return Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([key, value]) => wrapUntrusted(key, value as string))
    .join("\n\n");
}
