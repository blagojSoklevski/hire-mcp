# hire-mcp

**Self-hosted hiring intake over MCP.** Candidates apply from Claude Desktop, Cursor, or any MCP client. You run a deterministic HTTP service — **zero LLM cost on the employer side**.

[![Live demo](https://img.shields.io/badge/live_demo-hire--mcp.vercel.app-black?style=flat-square)](https://hire-mcp.vercel.app)
[![MCP endpoint](https://img.shields.io/badge/MCP-hire--mcp.vercel.app%2Fmcp-0A7EA4?style=flat-square)](https://hire-mcp.vercel.app/mcp)
[![Admin inbox](https://img.shields.io/badge/admin-applications-6B7280?style=flat-square)](https://hire-mcp.vercel.app/admin/applications)
[![License: MIT](https://img.shields.io/badge/license-MIT-green?style=flat-square)](./LICENSE)

### Try the live demo

| | |
|---|---|
| **Careers landing** | https://hire-mcp.vercel.app |
| **MCP endpoint** (paste into Cursor / Claude) | https://hire-mcp.vercel.app/mcp |
| **Admin inbox** | https://hire-mcp.vercel.app/admin/applications |
| **Health** | https://hire-mcp.vercel.app/health |

Open the landing page → copy the MCP config → connect your client → apply in chat → refresh the admin inbox.

![hire-mcp demo — apply in chat, then review the Markdown CV preview in the admin inbox](docs/demo.gif)

> Not a candidate auto-apply bot, paid ATS wrapper, or agent marketplace. This is an MIT **employer intake** template you white-label and host yourself.

## Why I built this

Hiring still dumps people into forms while their AI assistants sit unused. I wanted a concrete answer: **what if the careers page was an MCP server?** Companies keep control of roles, screening questions, and sinks (Slack / JSONL / webhooks). Candidates stay in the assistant they already trust. Building it end-to-end — sessions, validation, admin inbox, deploy paths — is the kind of product engineering I want to do for a living.

## Quick start (3 steps)

**1. Run it**

```bash
npm install
cp .env.example .env
npm run dev
```

**2. Connect Cursor / Claude Desktop**

```json
{
  "mcpServers": {
    "northbeam": {
      "url": "http://127.0.0.1:8787/mcp"
    }
  }
}
```

**3. Apply in chat**

Reload the client, start a **new** chat, and ask it to list open roles and help you apply. Or run the automated suite / optional MCP smoke simulator:

```bash
npm test                 # unit + integration
npm run test:unit
npm run test:integration
npm run test:smoke       # manual end-to-end MCP smoke
```

- Landing + copy-paste config: http://localhost:8787
- Admin inbox: http://localhost:8787/admin/applications
- MCP endpoint: http://localhost:8787/mcp

### Live demo (no install)

Skip local setup and hit the hosted Northbeam demo:

| Link | URL |
|------|-----|
| Landing + copy-paste config | [hire-mcp.vercel.app](https://hire-mcp.vercel.app) |
| MCP URL for Cursor / Claude Desktop | `https://hire-mcp.vercel.app/mcp` |
| Admin inbox (see submitted apps) | [hire-mcp.vercel.app/admin/applications](https://hire-mcp.vercel.app/admin/applications) |

```json
{
  "mcpServers": {
    "northbeam": {
      "url": "https://hire-mcp.vercel.app/mcp"
    }
  }
}
```

1. Add the JSON above to Cursor / Claude Desktop MCP settings.
2. Start a **new** chat and ask it to list open roles and help you apply.
3. Open the [admin inbox](https://hire-mcp.vercel.app/admin/applications) to review the submission.

Free Vercel + Upstash demo (sessions and applications share Redis across serverless isolates). For your own deploy, set `MCP_PUBLIC_URL` to your public `/mcp` URL so the landing page shows the right client config.

## White-label setup

1. Edit `config/company.json` — name, careers URL, hiring email, privacy policy, retention days.
2. Replace Markdown under `config/culture/`.
3. Add one public Markdown file per role in `jobs/` (no screening questions in this file).
4. Add screening questions + optional challenge in `private/questions/<role_id>.json`.
5. Set `WEBHOOK_URL` for Slack/Discord (optional; console sink always logs).
6. Set `MCP_PUBLIC_URL` to your public `/mcp` URL and deploy.

### Job frontmatter (public)

```yaml
---
id: senior-fullstack
title: Senior Fullstack Engineer
department: Engineering
location: Remote (EU-friendly)
employment_type: full-time
remote: true
status: open
summary: Short card summary for list_open_roles.
compensation: Optional band text
---

## Full description in Markdown
```

### Private questions

`private/questions/senior-fullstack.json`:

```json
{
  "screening_questions": [
    { "id": "why-role", "prompt": "Why this role?" }
  ],
  "challenge": {
    "title": "Optional mini-challenge",
    "prompt": "Realistic short task…"
  }
}
```

## MCP surface

| Kind | Name | Purpose |
|------|------|---------|
| Tool | `list_open_roles` | Filterable open-role list |
| Tool | `get_role_details` | Public JD only (questions stay hidden) |
| Tool | `start_application` | Creates a **session_id** + basics checklist |
| Tool | `provide_applicant_info` | Save bio + consent (`session_id` required) |
| Tool | `provide_cv` | Save CV/resume as **plain Markdown** text |
| Tool | `get_next_question` | Exactly one next step (CV → question → challenge) |
| Tool | `answer_question` | Save one screening answer |
| Tool | `answer_challenge` | Save challenge response |
| Tool | `abandon_application` | Cancel one session |
| Tool | `preview_application` | Validate session draft |
| Tool | `submit_application` | Submit completed session |
| Tool | `check_application_status` | Receipt confirmation (no sensitive PII) |
| Resource | `company://about` etc. | Culture docs |
| Prompt | `apply-for-role` | Guided conversational apply workflow |

**Apply flow:** `start_application` → keep `session_id` → basics → `provide_applicant_info` → **Markdown CV** via `get_next_question` / `provide_cv` → **one question at a time** via `get_next_question` / `answer_question` → preview → submit.

The admin inbox renders a live Markdown **preview** of each CV (plus a raw Markdown tab).

Every follow-up tool requires `session_id`. Concurrent candidates each get their own session; they do not share a global “active application” slot. Idle sessions expire (`SESSION_TTL_MS`, default 6h).

## Where do applications go?

After `submit_application`:

1. **Admin inbox:** open `/admin/applications` in the browser (auto-refreshes every 5s) — live demo: https://hire-mcp.vercel.app/admin/applications
2. **Store:** local `data/applications.jsonl` by default; **Upstash Redis** when `UPSTASH_*` is set (Vercel)
3. **Console:** logged on the server / MCP process stderr
4. **Slack/Discord:** if `WEBHOOK_URL` is set

The admin page is a thin view over that store with inline status updates (`new`, `reviewing`, `interview`, `rejected`, `hired`).

## Slack webhook (demo sink)

1. In Slack: **Apps → Incoming Webhooks → Add to Slack** → choose a `#hiring` channel.
2. Copy the webhook URL into `.env`:

```bash
WEBHOOK_URL=https://hooks.slack.com/services/...
WEBHOOK_FORMAT=slack
```

3. Run `npm run test:smoke` — you should see a console log and a Slack message with delimited candidate fields.

Discord: set `WEBHOOK_FORMAT=discord`.

## Security defaults

- Per-IP rate limiting (in-memory)
- Duplicate `(email + role_id)` cooldown (default 24h)
- Strict Zod length/URL bounds
- Candidate text wrapped in `<candidate_untrusted_input>` delimiters before sink delivery
- Explicit `consent_accepted: true` + privacy policy URL + retention days
- Human `mailto:` fallback on the landing page

## Deploy

Sessions, receipts, duplicate cooldowns, and (on Upstash) the admin application inbox use a small KV layer (`src/store/kv.ts`):

- **Default:** in-memory sessions + local JSONL applications (local + single-process Railway/Docker)
- **Vercel / multi-instance:** set Upstash Redis env vars so every serverless isolate shares sessions **and** submitted applications

| Target | Notes |
|--------|--------|
| **Railway / Docker** | Works out of the box with memory KV. `Dockerfile` copies `config/`, `jobs/`, and `private/`. |
| Node | `npm run build && npm start` |
| **Vercel** | Supported. Create a free [Upstash Redis](https://upstash.com) DB, then set `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` in the Vercel project. Also set `MCP_PUBLIC_URL`. |
| Cloudflare Workers | Same Upstash env vars if you need shared session state. |

### Vercel + Upstash checklist

1. Deploy the repo to Vercel (root directory = this project).
2. In Upstash: create Redis → copy REST URL + token into Vercel env.
3. Set `MCP_PUBLIC_URL=https://your-app.vercel.app/mcp`.
4. Optional: `WEBHOOK_URL` for Slack.
5. Open the landing page, copy the MCP config into Cursor, run a full apply — then check `/admin/applications`.

Set `MCP_PUBLIC_URL` to your public `/mcp` URL so the landing page copies the right client config.

```bash
docker build -t hire-mcp .
docker run --rm -p 8787:8787 -e WEBHOOK_URL -e MCP_PUBLIC_URL hire-mcp
```

## Stack

- TypeScript + Hono
- `@modelcontextprotocol/server` + `@modelcontextprotocol/hono`
- Streamable HTTP (stateless transport; application state keyed by `session_id`)
- Pluggable KV (memory or Upstash Redis) for sessions / receipts / duplicates / admin applications
- Zod v4 validation
- Local Markdown + private JSON loaders

## License

MIT
