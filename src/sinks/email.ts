import type { ApplicationSink } from "./types.js";

/** Candidate confirmation email via Resend HTTP API. */
export const emailSink: ApplicationSink = {
  name: "email",
  enabled: () =>
    Boolean(process.env.RESEND_API_KEY?.trim()) && Boolean(process.env.EMAIL_FROM?.trim()),
  async deliver(ctx) {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.EMAIL_FROM?.trim();
    if (!apiKey || !from) {
      return { sink: "email", ok: false, detail: "RESEND_API_KEY / EMAIL_FROM not set" };
    }

    const replyTo =
      process.env.EMAIL_REPLY_TO?.trim() || ctx.company.hiringEmail || undefined;

    const subject = `Application received — ${ctx.role.title} at ${ctx.company.name}`;
    const text = [
      `Hi ${ctx.application.full_name},`,
      "",
      `We received your application for ${ctx.role.title} at ${ctx.company.name}.`,
      "",
      `Receipt ID: ${ctx.receipt.receipt_id}`,
      `Submitted: ${ctx.receipt.submitted_at}`,
      "",
      ctx.receipt.next_steps,
      "",
      `Privacy: ${ctx.company.privacyPolicyUrl}`,
      `Retention: ${ctx.company.retentionDays} days`,
      "",
      `— ${ctx.company.name} hiring`,
    ].join("\n");

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [ctx.application.email],
        reply_to: replyTo,
        subject,
        text,
      }),
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) {
      return {
        sink: "email",
        ok: false,
        detail: `HTTP ${res.status} ${await res.text().catch(() => "")}`.trim(),
      };
    }

    return { sink: "email", ok: true };
  },
};
