import type { SinkResult } from "../types.js";
import { consoleSink } from "./console.js";
import { emailSink } from "./email.js";
import { fileSink } from "./file.js";
import type { ApplicationSink, SinkContext } from "./types.js";
import { webhookSink } from "./webhook.js";

const sinks: ApplicationSink[] = [consoleSink, fileSink, webhookSink, emailSink];

export async function deliverApplication(ctx: SinkContext): Promise<SinkResult[]> {
  const active = sinks.filter((s) => s.enabled());
  const results: SinkResult[] = [];

  for (const sink of active) {
    try {
      results.push(await sink.deliver(ctx));
    } catch (err) {
      results.push({
        sink: sink.name,
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return results;
}

export type { SinkContext };
