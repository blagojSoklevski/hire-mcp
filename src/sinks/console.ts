import { formatDelimitedFields } from "../middleware/injection.js";
import type { ApplicationSink } from "./types.js";

export const consoleSink: ApplicationSink = {
  name: "console",
  enabled: () => true,
  async deliver(ctx) {
    const answers = ctx.application.answers
      .map((a) => `${a.question_id}: ${a.answer}`)
      .join("\n");

    const body = [
      `[hire-mcp] New application ${ctx.receipt.receipt_id}`,
      `Company: ${ctx.company.name}`,
      `Role: ${ctx.role.title} (${ctx.role.id})`,
      `Submitted: ${ctx.receipt.submitted_at}`,
      "",
      formatDelimitedFields({
        full_name: ctx.application.full_name,
        email: ctx.application.email,
        links: ctx.application.links.join(", "),
        summary: ctx.application.summary,
        cv_markdown: ctx.application.cv_markdown,
        answers,
        challenge_response: ctx.application.challenge_response,
      }),
    ].join("\n");

    // stderr so stdio MCP transport is not corrupted by application logs
    console.error(body);
    return { sink: "console", ok: true };
  },
};
