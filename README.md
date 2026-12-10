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
| **Admin inbox** (demo mode — sample data only) | https://hire-mcp.vercel.app/admin/applications |
| **Health** | https://hire-mcp.vercel.app/health |

Open the landing page → copy the MCP config → connect your client → apply in chat → refresh the admin inbox.

![hire-mcp demo — apply in chat, then review the Markdown CV preview in the admin inbox](docs/demo.gif)

> Not a candidate auto-apply bot, paid ATS wrapper, or agent marketplace. This is an MIT **employer intake** template you white-label and host yourself.

## Why I built this

Hiring still dumps people into forms while their AI assistants sit unused. I wanted a concrete answer: **what if the careers page was an MCP server?** Companies keep control of roles, screening questions, and sinks (Slack / JSONL / webhooks). Candidates stay in the assistant they already trust. Building it end-to-end — sessions, validation, admin inbox, deploy paths — is the kind of product engineering I want to do for a living.

## Quick start (local)

```bash
npm install
cp .env.example .env
# For local exploration of the inbox without a token:
echo 'DEMO_MODE=1' >> .env
npm run init:company   # optional wizard to rewrite config/company.json
npm run doctor         # soft warnings on placeholders
npm run dev
```

Connect Cursor / Claude Desktop:

```json
{
  "mcpServers": {
    "northbeam": {
      "url": "http://127.0.0.1:8787/mcp"
    }
  }
}
```

Reload the client, start a **new** chat, and ask it to list open roles and help you apply.

```bash
npm test                 # unit + integration
npm run test:unit
npm run test:integration
npm run test:smoke       # manual end-to-end MCP smoke
```

- Landing + copy-paste config: http://localhost:8787
- Admin inbox: http://localhost:8787/admin/applications
- MCP endpoint: http://localhost:8787/mcp

## Demo vs accepting real applications

| Mode | Env | Behavior |
|------|-----|----------|
| **Public demo** | `DEMO_MODE=1` | `/admin` is open. Fine for the hosted demo only. Banner warns “not for real applicants.” |
| **Production** | `ADMIN_TOKEN=…` | `/admin` requires `Authorization: Bearer …`, `X-Admin-Token`, or `?admin_token=`. |
| **Misconfigured prod** | neither, `NODE_ENV=production` | `/admin` returns 503 until you set one of the above. |

Before go-live:

```bash
npm run init:company -- --name "Acme" --email hiring@acme.com --privacy https://acme.com/privacy --careers https://acme.com/careers
cp examples/questions/*.json private/questions/
# edit jobs/ + config/culture/
# set ADMIN_TOKEN, MCP_PUBLIC_URL, TRUST_PROXY=1 (on Vercel/Railway), optional WEBHOOK_URL / Resend
npm run doctor -- --strict
```

## White-label setup

1. Edit `config/company.json` — name, careers URL, hiring email, privacy policy, retention days, optional `logoUrl` / `accentColor` / `applyBlurb`.
2. Replace Markdown under `config/culture/`.
3. Add one public Markdown file per role in `jobs/` (no screening questions in this file).
4. Copy `examples/questions/<role_id>.json` → `private/questions/<role_id>.json` and edit. `private/questions/*.json` is gitignored so real questions stay out of the repo.
5. Set sinks: `WEBHOOK_URL`, and/or `RESEND_API_KEY` + `EMAIL_FROM` (see [docs/SINKS.md](./docs/SINKS.md)).
6. Set `MCP_PUBLIC_URL` to your public `/mcp` URL and deploy with `ADMIN_TOKEN` (not `DEMO_MODE`).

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

`private/questions/senior-fullstack.json` (from examples):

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
| Tool | `check_application_status` | Receipt + review status (no sensitive PII) |
| Resource | `company://about` etc. | Culture docs |
| Prompt | `apply-for-role` | Guided conversational apply workflow |

**Apply flow:** `start_application` → keep `session_id` → basics → `provide_applicant_info` → **Markdown CV** via `get_next_question` / `provide_cv` → **one question at a time** → preview → submit.

Every follow-up tool requires `session_id`. Idle sessions expire (`SESSION_TTL_MS`, default 6h).

## Where do applications go?

After `submit_application` (store write succeeds first; then sinks):

1. **Admin inbox:** `/admin/applications` (CSV export, delete, mailto templates, status/notes)
2. **Store:** local `data/applications.jsonl` by default; **Upstash Redis** (one key per application) when `UPSTASH_*` is set
3. **Console / Slack / email:** see [docs/SINKS.md](./docs/SINKS.md)

Consent is stored as `consented_at` + privacy URL + retention days. Run `npm run purge:expired` (or set `RETENTION_PURGE=1` on boot) to delete past-retention rows. Use admin Delete for right-to-erasure requests to `hiringEmail`.

## Security defaults

- Admin lock via `ADMIN_TOKEN` (or explicit `DEMO_MODE=1`)
- Per-IP rate limiting (Upstash-backed when Redis is configured); set `TRUST_PROXY=1` behind Vercel/Railway
- Atomic duplicate `(email + role_id)` cooldown (no receipt id leaked to other candidates)
- Strict Zod length/URL bounds (http(s) links only)
- Candidate text sanitized before webhook delivery; optional `WEBHOOK_SECRET` HMAC
- Explicit `consent_accepted: true` + privacy policy URL + retention days
- Human `mailto:` fallback on the landing page

## Deploy

| Target | Notes |
|--------|--------|
| **Railway / Docker** | Works with memory KV. Mount a volume on `/app/data` for JSONL. Set `ADMIN_TOKEN`. |
| Node | `npm run build && npm start` (loads `.env` when present) |
| **Vercel** | Set Upstash Redis + `MCP_PUBLIC_URL` + `ADMIN_TOKEN` + `TRUST_PROXY=1`. Use `DEMO_MODE=1` only for a public demo. |
| Cloudflare Workers | **Experimental / not supported** in this release (Node filesystem loaders). |

```bash
docker build -t hire-mcp .
docker run --rm -p 8787:8787 \
  -e ADMIN_TOKEN -e MCP_PUBLIC_URL -e WEBHOOK_URL \
  -v hire-data:/app/data \
  hire-mcp
```

### Vercel + Upstash checklist

1. Deploy the repo to Vercel.
2. Create Upstash Redis → set `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`.
3. Set `MCP_PUBLIC_URL`, `ADMIN_TOKEN` (or `DEMO_MODE=1` for demo only), `TRUST_PROXY=1`.
4. Optional: `WEBHOOK_URL`, Resend keys.
5. `npm run doctor -- --strict` locally against the same env values.

## Stack

- TypeScript + Hono
- `@modelcontextprotocol/server` + `@modelcontextprotocol/hono`
- Streamable HTTP (stateless transport; application state keyed by `session_id`)
- Pluggable KV (memory or Upstash Redis)
- Zod v4 validation
- Local Markdown + private/example JSON loaders

## License

MIT
