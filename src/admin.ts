import { loadCompanyConfig } from "./loaders/company.js";
import { loadJobs } from "./loaders/jobs.js";
import { renderMarkdownSafe } from "./markdown.js";
import {
  applicationsStoreLabel,
  applicationStatuses,
  listStoredApplications,
} from "./store/applications.js";
import type { ApplicationReviewStatus, StoredApplication } from "./types.js";

type AdminAnswer = {
  question_id: string;
  question: string;
  answer: string;
};

export type AdminApplication = Omit<StoredApplication, "answers"> & {
  answers: AdminAnswer[];
  challenge_title: string | null;
  challenge_prompt: string | null;
  preview: string;
  /** Server-rendered safe HTML preview of cv_markdown. */
  cv_html: string;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function previewText(value: string, max = 96): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

export async function getAdminApplicationsPayload(): Promise<AdminApplication[]> {
  const roles = loadJobs();
  const byId = new Map(roles.map((role) => [role.id, role]));

  return (await listStoredApplications()).map((app) => {
    const role = byId.get(app.role_id);
    const prompts = new Map((role?.screening_questions ?? []).map((q) => [q.id, q.prompt]));
    return {
      ...app,
      notes: app.notes ?? "",
      answers: app.answers.map((a) => ({
        question_id: a.question_id,
        question: prompts.get(a.question_id) ?? a.question_id,
        answer: a.answer,
      })),
      challenge_title: role?.challenge?.title ?? null,
      challenge_prompt: role?.challenge?.prompt ?? null,
      preview: previewText(app.summary),
      cv_html: app.cv_markdown?.trim() ? renderMarkdownSafe(app.cv_markdown) : "",
    };
  });
}

function buildRoleOptions(apps: AdminApplication[]): string[] {
  return [...new Set(apps.map((a) => a.role_title).sort((a, b) => a.localeCompare(b)))];
}

function buildStatusCounts(apps: AdminApplication[], statuses: ApplicationReviewStatus[]) {
  const counts: Record<string, number> = { all: apps.length };
  for (const s of statuses) counts[s] = 0;
  for (const app of apps) counts[app.status] = (counts[app.status] ?? 0) + 1;
  return counts;
}

export async function renderApplicationsCsv(): Promise<string> {
  const apps = await getAdminApplicationsPayload();
  const headers = [
    "receipt_id",
    "submitted_at",
    "status",
    "role_title",
    "full_name",
    "email",
    "summary",
    "links",
    "notes",
    "consented_at",
    "privacy_policy_url",
    "retention_days",
  ];
  const escape = (v: string) => `"${v.replaceAll('"', '""')}"`;
  const rows = apps.map((app) =>
    [
      app.receipt_id,
      app.submitted_at,
      app.status,
      app.role_title,
      app.full_name,
      app.email,
      app.summary,
      app.links.join(" "),
      app.notes ?? "",
      app.consented_at ?? "",
      app.privacy_policy_url ?? "",
      String(app.retention_days ?? ""),
    ]
      .map((cell) => escape(String(cell)))
      .join(","),
  );
  return `${headers.join(",")}\n${rows.join("\n")}\n`;
}

export async function renderApplicationsAdmin(
  opts: { demo?: boolean } = {},
): Promise<string> {
  const company = loadCompanyConfig();
  const applications = await getAdminApplicationsPayload();
  const filePath = applicationsStoreLabel();
  const statuses = applicationStatuses().filter((s) => s !== "archived");
  const roleOptions = buildRoleOptions(applications);
  const counts = buildStatusCounts(applications, applicationStatuses());

  const roleFilterOptions = roleOptions
    .map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`)
    .join("");

  const statusPills = ["all", ...statuses]
    .map((s) => {
      const label = s === "all" ? "All" : s[0]!.toUpperCase() + s.slice(1);
      const n = counts[s] ?? 0;
      return `<button class="pill" data-pill="${s}" type="button">${escapeHtml(label)} <span class="pill-count" data-pill-count="${s}">${n}</span></button>`;
    })
    .join("");

  const appDataJson = JSON.stringify(applications).replaceAll("<", "\\u003c");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(company.name)} Applications</title>
  <style>
    :root {
      --bg: #FAFAFA;
      --surface: #FFFFFF;
      --line: #E5E7EB;
      --text: #111827;
      --muted: #6B7280;
      --muted2: #9CA3AF;
      --accent: #111827;
      --radius: 12px;
      --selected: #EEF2FF;
      --selected-bar: #111827;
    }
    * { box-sizing: border-box; }
    html, body { height: 100%; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font: 14px/1.45 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
      -webkit-font-smoothing: antialiased;
      overflow: hidden;
    }
    .shell {
      height: 100vh;
      max-width: 1560px;
      margin: 0 auto;
      padding: 16px;
      display: grid;
      grid-template-rows: auto auto minmax(0, 1fr);
      gap: 12px;
    }
    .header { display:flex; justify-content:space-between; align-items:end; gap:12px; }
    .title { margin: 0; font-size: 26px; letter-spacing: -0.03em; font-weight: 650; }
    .meta { margin: 4px 0 0; color: var(--muted); font-size: 12px; display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
    .meta button, .ghost-btn {
      border: 0; background: none; color: var(--muted2); cursor: pointer; font: inherit; padding: 0;
      text-decoration: underline dotted;
    }
    .hint {
      color: var(--muted2);
      font-size: 12px;
      white-space: nowrap;
    }
    .toolbar {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto auto;
      gap: 8px;
      align-items: center;
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      padding: 8px;
    }
    .pills {
      display:flex;
      gap: 4px;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .pills::-webkit-scrollbar { display: none; }
    .pill {
      border: 1px solid transparent;
      border-radius: 999px;
      background: transparent;
      color: #4B5563;
      padding: 6px 10px;
      font: 12px/1.2 inherit;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
    }
    .pill.active {
      border-color: var(--line);
      color: #111827;
      background: #F3F4F6;
      font-weight: 600;
    }
    .pill-count {
      min-width: 18px;
      text-align: center;
      border-radius: 999px;
      padding: 1px 6px;
      font-variant-numeric: tabular-nums;
      color: #6B7280;
      background: #fff;
      border: 1px solid var(--line);
    }
    input[type="search"], select, textarea {
      border: 1px solid var(--line);
      border-radius: 10px;
      background: #fff;
      color: var(--text);
      padding: 8px 10px;
      font: inherit;
    }
    input[type="search"] { min-width: 220px; width: 240px; }
    select { min-width: 140px; }
    .visible-count {
      color: var(--muted);
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      padding: 0 4px;
      white-space: nowrap;
    }
    .workspace {
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(360px, 0.9fr) minmax(520px, 1.2fr);
      gap: 12px;
      align-items: stretch;
    }
    .list, .panel {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      min-height: 0;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .list-body, .panel-body {
      overflow: auto;
      min-height: 0;
      flex: 1 1 auto;
      -webkit-overflow-scrolling: touch;
    }
    .row {
      width: 100%;
      border: 0;
      border-bottom: 1px solid var(--line);
      background: #fff;
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 8px 12px;
      align-items: start;
      padding: 12px 14px;
      text-align: left;
      cursor: pointer;
      color: inherit;
      position: relative;
    }
    .row:last-child { border-bottom: 0; }
    .row:hover { background: #F9FAFB; }
    .row.active {
      background: var(--selected);
    }
    .row.active::before {
      content: "";
      position: absolute;
      left: 0; top: 0; bottom: 0;
      width: 3px;
      background: var(--selected-bar);
    }
    .row-main { min-width: 0; display: grid; gap: 2px; }
    .row-top { display:flex; justify-content:space-between; gap:10px; align-items:baseline; }
    .row-name {
      font-weight: 600;
      letter-spacing: -0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .row-time {
      color: var(--muted2);
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .row-role {
      color: var(--muted);
      font-size: 12px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .row-preview {
      color: #4B5563;
      font-size: 12px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .row-side { display:flex; flex-direction:column; align-items:flex-end; gap:6px; }
    .status-badge {
      display: inline-block;
      border: 1px solid;
      border-radius: 999px;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 600;
      text-transform: capitalize;
      white-space: nowrap;
    }
    .empty {
      padding: 28px;
      color: var(--muted);
      text-align: center;
    }
    .overlay { display: none; }
    .panel-head {
      padding: 16px 18px 12px;
      border-bottom: 1px solid var(--line);
      display: grid;
      gap: 10px;
      flex: 0 0 auto;
    }
    .panel-head-top {
      display:flex;
      justify-content:space-between;
      align-items:start;
      gap: 10px;
    }
    .panel-head h2 { margin: 0; font-size: 22px; letter-spacing: -0.02em; }
    .panel-sub {
      margin: 4px 0 0;
      color: var(--muted);
      word-break: break-word;
    }
    .meta-line {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--muted);
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      flex-wrap: wrap;
    }
    .actions {
      display:flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .action-btn, .copy-btn, .close-btn, .status-btn {
      border: 1px solid var(--line);
      background: #fff;
      border-radius: 999px;
      padding: 6px 10px;
      font: 12px/1.2 inherit;
      cursor: pointer;
      color: #374151;
      text-decoration: none;
    }
    .action-btn:hover, .copy-btn:hover, .status-btn:hover { background: #F9FAFB; }
    .close-btn { display: none; border-radius: 10px; }
    .status-quick { display:flex; gap:6px; flex-wrap:wrap; }
    .status-btn.active {
      border-color: #111827;
      background: #F3F4F6;
      font-weight: 600;
      color: #111827;
    }
    .saved {
      color: #047857;
      font-size: 12px;
      display: none;
      align-self: center;
    }
    .saved.show { display: inline; }
    .panel-body {
      padding: 16px 18px 28px;
      display: grid;
      gap: 18px;
      align-content: start;
    }
    .section { display: grid; gap: 8px; }
    .section h4 {
      margin: 0;
      font-size: 11px;
      letter-spacing: .06em;
      text-transform: uppercase;
      color: var(--muted);
      font-weight: 600;
    }
    .facts {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px 16px;
    }
    .k { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: .05em; }
    .facts div { display:flex; flex-direction:column; gap:2px; }
    .prose {
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      word-break: break-word;
      color: #1F2937;
      line-height: 1.5;
    }
    .links { display:flex; gap:6px; flex-wrap:wrap; }
    .link-btn {
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 5px 10px;
      text-decoration: none;
      font-size: 12px;
      color: #1D4ED8;
      background: #fff;
      white-space: nowrap;
    }
    .qa-list { display:grid; gap: 12px; margin:0; padding:0; list-style:none; }
    .qa-item { display:grid; gap: 6px; padding-bottom: 12px; border-bottom: 1px solid var(--line); }
    .qa-item:last-child { border-bottom: 0; padding-bottom: 0; }
    .qa-q {
      margin: 0;
      color: var(--muted);
      font-size: 13px;
      font-weight: 500;
      line-height: 1.4;
    }
    .qa-a {
      margin: 0;
      color: var(--text);
      font-size: 14px;
      line-height: 1.5;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .challenge-prompt {
      margin: 0;
      color: var(--muted);
      font-size: 13px;
      white-space: pre-wrap;
    }
    .challenge-response {
      margin: 0;
      color: var(--text);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .cv-tabs {
      display: inline-flex;
      gap: 4px;
      margin: 0 0 10px;
    }
    .cv-tab {
      border: 1px solid var(--line);
      background: #fff;
      border-radius: 999px;
      padding: 4px 10px;
      font: 12px/1.2 inherit;
      color: var(--muted);
      cursor: pointer;
    }
    .cv-tab.active {
      background: #111827;
      border-color: #111827;
      color: #fff;
      font-weight: 600;
    }
    .md-preview {
      border: 1px solid var(--line);
      border-radius: 10px;
      background: #FCFCFD;
      padding: 14px 16px;
      overflow-wrap: anywhere;
      line-height: 1.55;
      font-size: 14px;
    }
    .md-preview h1, .md-preview h2, .md-preview h3 {
      margin: 0.85em 0 0.35em;
      letter-spacing: -0.02em;
      line-height: 1.25;
    }
    .md-preview h1 { font-size: 1.35rem; }
    .md-preview h2 { font-size: 1.15rem; }
    .md-preview h3 { font-size: 1.02rem; }
    .md-preview p { margin: 0.55em 0; }
    .md-preview ul, .md-preview ol { margin: 0.45em 0; padding-left: 1.25rem; }
    .md-preview li { margin: 0.2em 0; }
    .md-preview code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.9em;
      background: #F3F4F6;
      border-radius: 4px;
      padding: 0.1em 0.35em;
    }
    .md-preview pre {
      margin: 0.7em 0;
      padding: 10px 12px;
      overflow: auto;
      background: #111827;
      color: #F9FAFB;
      border-radius: 8px;
      font-size: 12px;
      line-height: 1.45;
    }
    .md-preview pre code { background: transparent; color: inherit; padding: 0; }
    .md-preview a { color: #1D4ED8; }
    .md-preview blockquote {
      margin: 0.7em 0;
      padding-left: 12px;
      border-left: 3px solid #D1D5DB;
      color: var(--muted);
    }
    .cv-raw {
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      line-height: 1.45;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: #111827;
      color: #E5E7EB;
      padding: 12px 14px;
      max-height: 480px;
      overflow: auto;
    }
    textarea#notes {
      width: 100%;
      min-height: 96px;
      resize: vertical;
    }
    .notes-row {
      display:flex;
      justify-content:space-between;
      align-items:center;
      gap: 8px;
    }
    .panel-empty {
      display:grid;
      place-items:center;
      height: 100%;
      color: var(--muted);
      padding: 24px;
      text-align: center;
    }
    .muted { color: var(--muted); }
    .poll-dot {
      width: 7px; height: 7px; border-radius: 50%;
      background: #86EFAC; display:inline-block;
    }
    .poll-dot.busy { background: #FCD34D; }

    @media (max-width: 1100px) {
      .toolbar { grid-template-columns: 1fr; }
      input[type="search"] { width: 100%; }
    }
    @media (max-width: 980px) {
      body { overflow: auto; }
      .shell { height: auto; min-height: 100vh; grid-template-rows: auto auto auto; }
      .workspace { display:block; }
      .list { max-height: none; overflow: visible; }
      .list-body { overflow: visible; }
      .overlay {
        display: block;
        position: fixed;
        inset: 0;
        background: rgba(17,24,39,0.2);
        opacity: 0;
        pointer-events: none;
        transition: .18s ease;
        z-index: 20;
      }
      .overlay.show { opacity: 1; pointer-events: auto; }
      .panel {
        position: fixed;
        top: 0; right: 0;
        width: min(560px, 96vw);
        height: 100vh;
        border-radius: 0;
        z-index: 30;
        transform: translateX(100%);
        transition: .22s ease;
      }
      .panel.show { transform: translateX(0); }
      .close-btn { display: inline-block; }
      .hint { display:none; }
    }
    @media (max-width: 700px) {
      .panel { width: 100vw; }
      .facts { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="shell">
    <header class="header">
      <div>
        <h1 class="title">Applications Inbox</h1>
        <p class="meta">
          <span>${escapeHtml(company.name)}</span>
          <span>·</span>
          <span class="poll-dot" id="poll-dot" title="Live updates"></span>
          <span id="poll-label">Live · 15s</span>
          <button type="button" id="store-info" title="${escapeHtml(filePath)}">storage path</button>
          <a class="ghost-btn" href="/admin/applications.csv">export CSV</a>
        </p>
        ${
          opts.demo
            ? `<p class="meta" style="color:#B45309">Demo data — not for real applicants. Set ADMIN_TOKEN and unset DEMO_MODE for production.</p>`
            : ""
        }
      </div>
      <div class="hint">j/k next · 1–5 status · Esc close</div>
    </header>

    ${applications.length ? `
      <section class="toolbar">
        <div class="pills" id="status-pills">${statusPills}</div>
        <input id="search" type="search" placeholder="Search candidate, role, email, summary, CV" />
        <select id="role-filter">
          <option value="">All roles</option>
          ${roleFilterOptions}
        </select>
        <select id="sort-by" title="Sort">
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
          <option value="status">Status</option>
          <option value="name">Name</option>
        </select>
        <div class="visible-count" id="visible-count"></div>
      </section>

      <section class="workspace">
        <section class="list">
          <div class="list-body" id="app-list"></div>
        </section>
        <aside class="panel" id="panel" aria-hidden="false"></aside>
      </section>
    ` : `<div class="empty">No applications yet. Submit one via MCP and this list updates automatically.</div>`}
  </div>

  <div class="overlay" id="overlay"></div>
  <script id="app-data" type="application/json">${appDataJson}</script>
  <script>
    const statuses = ['new','reviewing','interview','rejected','hired','archived'];
    const statusRank = Object.fromEntries(statuses.map((s, i) => [s, i]));
    const mailtoTemplates = {
      new: { subject: 'Thanks for applying', body: 'Thanks for applying. We received your application and will review it soon.' },
      reviewing: { subject: 'Your application is under review', body: 'Quick update: your application is under review. We will follow up with next steps.' },
      interview: { subject: 'Interview invitation', body: 'We would like to invite you to an interview. Please share a few times that work this week.' },
      rejected: { subject: 'Update on your application', body: 'Thank you for your interest. We will not be moving forward at this time, and we wish you the best.' },
      hired: { subject: 'Offer next steps', body: 'Congratulations — we would like to move forward. I will send offer details shortly.' },
      archived: { subject: 'Regarding your application', body: 'Following up regarding your application.' },
    };
    let apps = JSON.parse(document.getElementById('app-data')?.textContent || '[]');

    (function captureAdminToken() {
      const url = new URL(window.location.href);
      const fromQuery = url.searchParams.get('admin_token');
      if (fromQuery) {
        sessionStorage.setItem('hire_admin_token', fromQuery);
        url.searchParams.delete('admin_token');
        window.history.replaceState({}, '', url);
      }
    })();
    function adminHeaders(extra) {
      const headers = Object.assign({ 'content-type': 'application/x-www-form-urlencoded' }, extra || {});
      const token = sessionStorage.getItem('hire_admin_token');
      if (token) headers['x-admin-token'] = token;
      return headers;
    }

    const listEl = document.getElementById('app-list');
    const search = document.getElementById('search');
    const roleFilter = document.getElementById('role-filter');
    const sortBy = document.getElementById('sort-by');
    const visibleCount = document.getElementById('visible-count');
    const statusPills = Array.from(document.querySelectorAll('[data-pill]'));
    const overlay = document.getElementById('overlay');
    const panel = document.getElementById('panel');
    const pollDot = document.getElementById('poll-dot');
    const storeInfo = document.getElementById('store-info');

    let activeStatus = 'all';
    let activeReceipt = '';
    let visibleReceipts = [];
    const mobileMedia = window.matchMedia('(max-width: 980px)');

    function escapeHtmlClient(v) {
      return String(v ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
    }

    function roleLabel(link) {
      try { return new URL(link).hostname.replace(/^www\\./, ''); }
      catch { return 'Link'; }
    }

    function badge(status) {
      const tone = {
        new: ['#E0ECFF','#1D4ED8','#BFDBFE'],
        reviewing: ['#FFF7E6','#B45309','#FCD34D'],
        interview: ['#F3E8FF','#7C3AED','#DDD6FE'],
        rejected: ['#FEE2E2','#B91C1C','#FCA5A5'],
        hired: ['#DCFCE7','#15803D','#86EFAC'],
      }[status] || ['#EEF2FF','#1D4ED8','#C7D2FE'];
      return \`<span class="status-badge" style="background:\${tone[0]};color:\${tone[1]};border-color:\${tone[2]}">\${status}</span>\`;
    }

    function relativeTime(value) {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return value;
      const diff = Date.now() - d.getTime();
      const mins = Math.round(diff / 60000);
      if (mins < 1) return 'just now';
      if (mins < 60) return mins + 'm ago';
      const hours = Math.round(mins / 60);
      if (hours < 24) return hours + 'h ago';
      const days = Math.round(hours / 24);
      if (days < 7) return days + 'd ago';
      return new Intl.DateTimeFormat('en-US', {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
      }).format(d);
    }

    function formatTime(value) {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return value;
      return new Intl.DateTimeFormat('en-US', {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
      }).format(d);
    }

    function syncSelection(receiptId) {
      const url = new URL(window.location.href);
      if (receiptId) url.searchParams.set('selected', receiptId);
      else url.searchParams.delete('selected');
      window.history.replaceState({}, '', url);
    }

    function isMobile() { return mobileMedia.matches; }

    function updatePillCounts() {
      const c = { all: apps.length, new:0, reviewing:0, interview:0, rejected:0, hired:0, archived:0 };
      for (const a of apps) c[a.status] = (c[a.status] || 0) + 1;
      document.querySelectorAll('[data-pill-count]').forEach((el) => {
        const k = el.getAttribute('data-pill-count') || 'all';
        el.textContent = String(c[k] || 0);
      });
    }

    function setActivePill(status) {
      activeStatus = status;
      statusPills.forEach((pill) => {
        pill.classList.toggle('active', (pill.getAttribute('data-pill') || 'all') === status);
      });
    }

    function sortedApps() {
      const mode = sortBy?.value || 'newest';
      const copy = [...apps];
      copy.sort((a, b) => {
        if (mode === 'oldest') return a.submitted_at.localeCompare(b.submitted_at);
        if (mode === 'name') return a.full_name.localeCompare(b.full_name) || b.submitted_at.localeCompare(a.submitted_at);
        if (mode === 'status') {
          const d = (statusRank[a.status] ?? 99) - (statusRank[b.status] ?? 99);
          return d || b.submitted_at.localeCompare(a.submitted_at);
        }
        return b.submitted_at.localeCompare(a.submitted_at);
      });
      return copy;
    }

    function filteredApps() {
      const q = (search?.value || '').toLowerCase().trim();
      const role = roleFilter?.value || '';
      return sortedApps().filter((app) => {
        const matchesStatus = activeStatus === 'all' || app.status === activeStatus;
        const matchesRole = !role || app.role_title === role;
        const hay = [
          app.full_name, app.email, app.role_title, app.role_id, app.summary, app.cv_markdown || '', app.notes || '',
          ...(app.answers || []).flatMap((a) => [a.question, a.answer]),
          app.challenge_response || '',
        ].join(' ').toLowerCase();
        const matchesSearch = !q || hay.includes(q);
        return matchesStatus && matchesRole && matchesSearch;
      });
    }

    function renderList() {
      if (!listEl) return;
      const filtered = filteredApps();
      visibleReceipts = filtered.map((a) => a.receipt_id);
      if (visibleCount) visibleCount.textContent = filtered.length + ' of ' + apps.length + ' visible';

      listEl.innerHTML = filtered.map((app) => \`
        <button class="row\${app.receipt_id === activeReceipt ? ' active' : ''}" type="button"
          data-row data-receipt="\${escapeHtmlClient(app.receipt_id)}">
          <div class="row-main">
            <div class="row-top">
              <div class="row-name" title="\${escapeHtmlClient(app.full_name)}">\${escapeHtmlClient(app.full_name)}</div>
              <div class="row-time" title="\${escapeHtmlClient(app.submitted_at)}">\${escapeHtmlClient(relativeTime(app.submitted_at))}</div>
            </div>
            <div class="row-role">\${escapeHtmlClient(app.role_title)}</div>
            <div class="row-preview">\${escapeHtmlClient(app.preview || app.summary || '')}</div>
          </div>
          <div class="row-side">\${badge(app.status)}</div>
        </button>
      \`).join('') || '<div class="empty">No matches for this filter.</div>';

      listEl.querySelectorAll('[data-row]').forEach((row) => {
        row.addEventListener('click', () => openPanel(row.getAttribute('data-receipt') || ''));
      });
    }

    async function saveStatus(receiptId, status, statusSavedEl) {
      const body = new URLSearchParams({ receipt_id: receiptId, status });
      const res = await fetch('/admin/applications/status.json', {
        method: 'POST',
        headers: adminHeaders(),
        body: body.toString(),
      });
      if (!res.ok) throw new Error((await res.text()) || 'Failed to save status');
      const app = apps.find((a) => a.receipt_id === receiptId);
      if (app) {
        app.status = status;
        app.status_updated_at = new Date().toISOString();
      }
      updatePillCounts();
      renderList();
      if (statusSavedEl) {
        statusSavedEl.classList.add('show');
        setTimeout(() => statusSavedEl.classList.remove('show'), 1200);
      }
    }

    async function saveNotes(receiptId, notes, savedEl) {
      const body = new URLSearchParams({ receipt_id: receiptId, notes });
      const res = await fetch('/admin/applications/notes.json', {
        method: 'POST',
        headers: adminHeaders(),
        body: body.toString(),
      });
      if (!res.ok) throw new Error((await res.text()) || 'Failed to save notes');
      const app = apps.find((a) => a.receipt_id === receiptId);
      if (app) app.notes = notes;
      if (savedEl) {
        savedEl.classList.add('show');
        setTimeout(() => savedEl.classList.remove('show'), 1200);
      }
    }

    function slackSummary(app) {
      const answers = (app.answers || []).map((a, i) => (i + 1) + '. ' + (a.question || a.question_id) + '\\n' + a.answer).join('\\n\\n');
      return [
        '*' + app.full_name + '* · ' + app.role_title + ' · ' + app.status,
        app.email,
        '',
        app.summary,
        '',
        '*CV (Markdown)*',
        (app.cv_markdown || '').slice(0, 1500) || '_No CV_',
        '',
        '*Screening*',
        answers || '_No answers_',
        '',
        app.challenge_response ? ('*Challenge*\\n' + app.challenge_response) : '',
        '',
        'Receipt: ' + app.receipt_id,
      ].filter(Boolean).join('\\n');
    }

    function renderEmptyPanel() {
      if (!panel) return;
      panel.innerHTML = '<div class="panel-empty">Select an applicant to review.</div>';
      activeReceipt = '';
      if (overlay) overlay.classList.remove('show');
      panel.classList.remove('show');
      panel.setAttribute('aria-hidden', isMobile() ? 'true' : 'false');
      syncSelection('');
      renderList();
    }

    function openPanel(receiptId, updateUrl = true) {
      const app = apps.find((a) => a.receipt_id === receiptId);
      if (!app || !panel || !overlay) return;
      activeReceipt = receiptId;
      if (updateUrl) syncSelection(receiptId);
      renderList();

      const linkBtns = app.links.length
        ? app.links.map((link) => \`<a class="link-btn" href="\${escapeHtmlClient(link)}" target="_blank" rel="noreferrer">\${escapeHtmlClient(roleLabel(link))}</a>\`).join('')
        : '<span class="muted">No links</span>';

      const answers = app.answers.length
        ? \`<ul class="qa-list">\${app.answers.map((a, i) => \`
            <li class="qa-item">
              <p class="qa-q">\${i + 1}. \${escapeHtmlClient(a.question || a.question_id)}</p>
              <p class="qa-a">\${escapeHtmlClient(a.answer)}</p>
            </li>\`).join('')}</ul>\`
        : '<p class="muted">No answers</p>';

      const statusButtons = statuses.map((s) => {
        const active = s === app.status ? ' active' : '';
        return \`<button type="button" class="status-btn\${active}" data-status-select="\${s}">\${s}</button>\`;
      }).join('');

      panel.innerHTML = \`
        <div class="panel-head">
          <div class="panel-head-top">
            <div>
              <h2>\${escapeHtmlClient(app.full_name)}</h2>
              <p class="panel-sub">\${escapeHtmlClient(app.email)}</p>
              <div class="meta-line">
                <span>Receipt <code>\${escapeHtmlClient(app.receipt_id)}</code></span>
                <button class="copy-btn" type="button" data-copy="\${escapeHtmlClient(app.receipt_id)}">Copy ID</button>
              </div>
            </div>
            <button class="close-btn" id="close-panel" type="button">Close</button>
          </div>
          <div class="actions">
            <a class="action-btn" id="mailto-link" href="#">Email</a>
            <button class="action-btn" type="button" data-copy-email="\${escapeHtmlClient(app.email)}">Copy email</button>
            <button class="action-btn" type="button" id="copy-slack">Copy for Slack</button>
            <button class="action-btn" type="button" id="delete-app">Delete</button>
          </div>
          <div class="status-quick">
            \${statusButtons}
            <span class="saved" id="saved-msg">Saved</span>
          </div>
        </div>
        <div class="panel-body">
          <section class="section">
            <h4>Overview</h4>
            <div class="facts">
              <div><span class="k">Role</span><span>\${escapeHtmlClient(app.role_title)}</span></div>
              <div><span class="k">Submitted</span><span>\${escapeHtmlClient(formatTime(app.submitted_at))} · \${escapeHtmlClient(relativeTime(app.submitted_at))}</span></div>
              <div><span class="k">Status</span><span>\${badge(app.status)}</span></div>
              <div><span class="k">Updated</span><span>\${escapeHtmlClient(formatTime(app.status_updated_at))}</span></div>
              <div><span class="k">Consent</span><span>\${escapeHtmlClient(app.consented_at || 'legacy / not recorded')}</span></div>
              <div><span class="k">Privacy</span><span>\${escapeHtmlClient(app.privacy_policy_url || '—')} · \${escapeHtmlClient(String(app.retention_days || '—'))}d</span></div>
            </div>
          </section>

          <section class="section">
            <h4>Links</h4>
            <div class="links">\${linkBtns}</div>
          </section>

          <section class="section">
            <h4>Summary</h4>
            <p class="prose">\${escapeHtmlClient(app.summary)}</p>
          </section>

          <section class="section">
            <div class="notes-row">
              <h4>CV</h4>
              <div class="cv-tabs" role="tablist">
                <button type="button" class="cv-tab active" data-cv-tab="preview">Preview</button>
                <button type="button" class="cv-tab" data-cv-tab="raw">Markdown</button>
              </div>
            </div>
            \${app.cv_markdown
              ? \`<div id="cv-preview" class="md-preview">\${app.cv_html || ''}</div>
                 <pre id="cv-raw" class="cv-raw" hidden>\${escapeHtmlClient(app.cv_markdown)}</pre>\`
              : '<p class="muted">No CV submitted</p>'}
          </section>

          <section class="section">
            <h4>Screening questions &amp; answers</h4>
            \${answers}
          </section>

          <section class="section">
            <h4>\${escapeHtmlClient(app.challenge_title || 'Challenge')}</h4>
            \${app.challenge_prompt ? \`<p class="challenge-prompt">\${escapeHtmlClient(app.challenge_prompt)}</p>\` : ''}
            \${app.challenge_response
              ? \`<p class="challenge-response">\${escapeHtmlClient(app.challenge_response)}</p>\`
              : '<p class="muted">No challenge response</p>'}
          </section>

          <section class="section">
            <div class="notes-row">
              <h4>Internal notes</h4>
              <span class="saved" id="notes-saved">Saved</span>
            </div>
            <textarea id="notes" placeholder="Private recruiter notes…">\${escapeHtmlClient(app.notes || '')}</textarea>
            <div>
              <button class="action-btn" type="button" id="save-notes">Save notes</button>
            </div>
          </section>
        </div>
      \`;

      panel.querySelector('#close-panel')?.addEventListener('click', closePanel);
      panel.querySelectorAll('[data-copy]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await navigator.clipboard.writeText(btn.getAttribute('data-copy') || '');
          btn.textContent = 'Copied';
          setTimeout(() => (btn.textContent = 'Copy ID'), 1000);
        });
      });
      panel.querySelector('[data-copy-email]')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        await navigator.clipboard.writeText(btn.getAttribute('data-copy-email') || '');
        btn.textContent = 'Copied';
        setTimeout(() => (btn.textContent = 'Copy email'), 1000);
      });
      panel.querySelector('#copy-slack')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        await navigator.clipboard.writeText(slackSummary(app));
        btn.textContent = 'Copied';
        setTimeout(() => (btn.textContent = 'Copy for Slack'), 1200);
      });
      const mail = panel.querySelector('#mailto-link');
      if (mail) {
        const tpl = mailtoTemplates[app.status] || mailtoTemplates.new;
        const subject = encodeURIComponent(tpl.subject + ' — ' + app.role_title);
        const body = encodeURIComponent(tpl.body + '\\n\\nReceipt: ' + app.receipt_id);
        mail.setAttribute('href', 'mailto:' + app.email + '?subject=' + subject + '&body=' + body);
      }
      panel.querySelector('#delete-app')?.addEventListener('click', async () => {
        if (!confirm('Permanently delete this application?')) return;
        const body = new URLSearchParams({ receipt_id: app.receipt_id });
        const res = await fetch('/admin/applications/delete.json', {
          method: 'POST',
          headers: adminHeaders(),
          body: body.toString(),
        });
        if (!res.ok) {
          alert((await res.text()) || 'Delete failed');
          return;
        }
        apps = apps.filter((a) => a.receipt_id !== app.receipt_id);
        updatePillCounts();
        applyFiltersAndSelection();
      });
      panel.querySelectorAll('[data-status-select]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const next = btn.getAttribute('data-status-select');
          if (!next || next === app.status) return;
          try {
            await saveStatus(app.receipt_id, next, panel.querySelector('#saved-msg'));
            openPanel(app.receipt_id, false);
          } catch (err) {
            alert(err instanceof Error ? err.message : String(err));
          }
        });
      });
      panel.querySelector('#save-notes')?.addEventListener('click', async () => {
        const notes = panel.querySelector('#notes')?.value || '';
        try {
          await saveNotes(app.receipt_id, notes, panel.querySelector('#notes-saved'));
        } catch (err) {
          alert(err instanceof Error ? err.message : String(err));
        }
      });
      panel.querySelectorAll('[data-cv-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mode = btn.getAttribute('data-cv-tab');
          const preview = panel.querySelector('#cv-preview');
          const raw = panel.querySelector('#cv-raw');
          panel.querySelectorAll('[data-cv-tab]').forEach((t) => t.classList.toggle('active', t === btn));
          if (preview) preview.hidden = mode !== 'preview';
          if (raw) raw.hidden = mode !== 'raw';
        });
      });

      panel.setAttribute('aria-hidden', 'false');
      if (isMobile()) {
        overlay.classList.add('show');
        panel.classList.add('show');
      } else {
        overlay.classList.remove('show');
        panel.classList.remove('show');
      }
    }

    function closePanel() {
      if (!panel || !overlay) return;
      if (!isMobile()) return;
      panel.classList.remove('show');
      panel.setAttribute('aria-hidden', 'true');
      overlay.classList.remove('show');
    }

    function moveSelection(delta) {
      if (!visibleReceipts.length) return;
      const idx = Math.max(0, visibleReceipts.indexOf(activeReceipt));
      const next = visibleReceipts[(idx + delta + visibleReceipts.length) % visibleReceipts.length];
      if (next) openPanel(next);
    }

    function applyFiltersAndSelection() {
      renderList();
      if (activeReceipt && visibleReceipts.includes(activeReceipt)) {
        openPanel(activeReceipt, false);
        return;
      }
      if (visibleReceipts[0]) openPanel(visibleReceipts[0], false);
      else renderEmptyPanel();
    }

    async function pollApps() {
      if (pollDot) pollDot.classList.add('busy');
      try {
        const pollHeaders = {};
        const token = sessionStorage.getItem('hire_admin_token');
        if (token) pollHeaders['x-admin-token'] = token;
        const res = await fetch('/admin/applications.json', { cache: 'no-store', headers: pollHeaders });
        if (!res.ok) return;
        const next = await res.json();
        if (!Array.isArray(next)) return;
        const selectedNotes = panel?.querySelector('#notes');
        const editingNotes = selectedNotes && document.activeElement === selectedNotes;
        apps = next;
        updatePillCounts();
        renderList();
        if (activeReceipt && apps.some((a) => a.receipt_id === activeReceipt)) {
          if (!editingNotes) openPanel(activeReceipt, false);
        } else if (visibleReceipts[0]) {
          openPanel(visibleReceipts[0], false);
        }
      } catch (_) {
        // keep current UI if poll fails
      } finally {
        if (pollDot) pollDot.classList.remove('busy');
      }
    }

    overlay?.addEventListener('click', closePanel);
    storeInfo?.addEventListener('click', async () => {
      const path = storeInfo.getAttribute('title') || '';
      if (!path) return;
      await navigator.clipboard.writeText(path);
      storeInfo.textContent = 'copied path';
      setTimeout(() => (storeInfo.textContent = 'storage path'), 1200);
    });

    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') { closePanel(); return; }
      if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); moveSelection(1); return; }
      if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); moveSelection(-1); return; }
      if (['1','2','3','4','5'].includes(e.key) && activeReceipt) {
        const next = statuses[Number(e.key) - 1];
        if (!next) return;
        saveStatus(activeReceipt, next, panel?.querySelector('#saved-msg'))
          .then(() => openPanel(activeReceipt, false))
          .catch((err) => alert(err instanceof Error ? err.message : String(err)));
      }
    });

    statusPills.forEach((pill) => {
      pill.addEventListener('click', () => {
        setActivePill(pill.getAttribute('data-pill') || 'all');
        applyFiltersAndSelection();
      });
    });
    search?.addEventListener('input', applyFiltersAndSelection);
    roleFilter?.addEventListener('change', applyFiltersAndSelection);
    sortBy?.addEventListener('change', applyFiltersAndSelection);

    mobileMedia.addEventListener('change', () => {
      if (activeReceipt) openPanel(activeReceipt, false);
    });

    setActivePill('all');
    updatePillCounts();
    const selectedId = new URLSearchParams(window.location.search).get('selected') || '';
    activeReceipt = selectedId;
    applyFiltersAndSelection();
    setInterval(pollApps, 15000);
  </script>
</body>
</html>`;
}
