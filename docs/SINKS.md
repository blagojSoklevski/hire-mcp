# Application sinks

After a successful `submit_application`, hire-mcp delivers the application to every **enabled** sink. The durable store write happens first; sinks are best-effort notifications.

## Built-in sinks

| Sink | Enable with | Notes |
|------|-------------|--------|
| `console` | always on | Logs a summary to stderr |
| `file` | `APPLICATIONS_LOG` not `0` | Confirms the durable store location (JSONL or Upstash) |
| `webhook` | `WEBHOOK_URL` | Slack (`WEBHOOK_FORMAT=slack`, default) or Discord (`discord`) |
| `email` | `RESEND_API_KEY` + `EMAIL_FROM` | Candidate confirmation via [Resend](https://resend.com) |

### Webhook hardening

- 8s timeout via `AbortSignal.timeout`
- Candidate text is escaped / delimiter-safe before send
- Optional `WEBHOOK_SECRET` → `X-Hire-MCP-Signature: sha256=<hmac>` over the raw JSON body

Verify signatures with HMAC-SHA256 of the request body using your secret.

## Adding a custom sink

1. Create `src/sinks/my-ats.ts` implementing `ApplicationSink` from `src/sinks/types.ts`:

```ts
import type { ApplicationSink } from "./types.js";

export const myAtsSink: ApplicationSink = {
  name: "my-ats",
  enabled: () => Boolean(process.env.MY_ATS_URL?.trim()),
  async deliver(ctx) {
    // POST ctx.application + ctx.receipt to your ATS
    return { sink: "my-ats", ok: true };
  },
};
```

2. Register it in `src/sinks/index.ts` in the `sinks` array.
3. Document the env vars in `.env.example` and your fork’s README.
4. Keep sink failures isolated — `deliverApplication` already catches throws and returns `{ ok: false, detail }`.

## Interface

```ts
export interface ApplicationSink {
  name: string;
  enabled(): boolean;
  deliver(ctx: SinkContext): Promise<SinkResult>;
}
```

`SinkContext` includes `company`, `role`, `application`, and `receipt`.
