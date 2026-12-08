import type { StoredApplication } from "../types.js";
import {
  appendStoredApplication,
  applicationsStoreLabel,
} from "../store/applications.js";
import type { ApplicationSink } from "./types.js";

export const fileSink: ApplicationSink = {
  name: "file",
  enabled: () => process.env.APPLICATIONS_LOG !== "0",
  async deliver(ctx) {
    const record: Omit<StoredApplication, "status" | "status_updated_at"> = {
      receipt_id: ctx.receipt.receipt_id,
      submitted_at: ctx.receipt.submitted_at,
      company: ctx.company.name,
      role_id: ctx.role.id,
      role_title: ctx.role.title,
      full_name: ctx.application.full_name,
      email: ctx.application.email,
      links: ctx.application.links,
      summary: ctx.application.summary,
      cv_markdown: ctx.application.cv_markdown,
      answers: ctx.application.answers,
      challenge_response: ctx.application.challenge_response ?? null,
      consent_accepted: ctx.application.consent_accepted,
      notes: "",
    };

    const location = await appendStoredApplication(record);
    console.error(`[hire-mcp] Saved application to ${location}`);
    return { sink: "file", ok: true, detail: applicationsStoreLabel() };
  },
};
