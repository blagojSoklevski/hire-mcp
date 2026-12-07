import { formatDelimitedFields } from "../middleware/injection.js";
import type { ApplicationSink } from "./types.js";

export const webhookSink: ApplicationSink = {
  name: "webhook",
  enabled: () => Boolean(process.env.WEBHOOK_URL?.trim()),
  async deliver(ctx) {
    const url = process.env.WEBHOOK_URL?.trim();
    if (!url) return { sink: "webhook", ok: false, detail: "WEBHOOK_URL not set" };

    const answers = ctx.application.answers
      .map((a) => `• ${a.question_id}: ${a.answer}`)
      .join("\n");

    const text = [
      `*New application* \`${ctx.receipt.receipt_id}\``,
      `*Company:* ${ctx.company.name}`,
      `*Role:* ${ctx.role.title} (\`${ctx.role.id}\`)`,
      `*When:* ${ctx.receipt.submitted_at}`,
      "",
      formatDelimitedFields({
        full_name: ctx.application.full_name,
        email: ctx.application.email,
        links: ctx.application.links.join(", "),
        summary: ctx.application.summary,
        cv_markdown: ctx.application.cv_markdown.slice(0, 3500),
        answers,
        challenge_response: ctx.application.challenge_response,
      }),
    ].join("\n");

    // Slack incoming webhooks accept { text }; Discord often wants { content }.
    const payload =
      process.env.WEBHOOK_FORMAT === "discord"
        ? { content: text.slice(0, 1900) }
        : { text };

    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      return {
        sink: "webhook",
        ok: false,
        detail: `HTTP ${res.status} ${await res.text().catch(() => "")}`.trim(),
      };
    }

    return { sink: "webhook", ok: true };
  },
};
