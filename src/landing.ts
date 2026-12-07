import { loadCompanyConfig } from "./loaders/company.js";
import { getOpenRoles } from "./loaders/jobs.js";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderLandingPage(requestUrl: URL): string {
  const company = loadCompanyConfig();
  const mcpUrl =
    process.env.MCP_PUBLIC_URL?.trim() ||
    company.mcpPublicUrl ||
    `${requestUrl.origin}/mcp`;
  const roles = getOpenRoles();
  const starterPrompt = `Connect to the ${company.name} hiring MCP and help me apply. Start by listing open roles, then walk me through the apply-for-role workflow.`;

  const claudeDesktop = {
    mcpServers: {
      [slugify(company.name)]: {
        url: mcpUrl,
      },
    },
  };

  // Grock = new primary client label (was Cursor — keep both so demos/docs stay recognizable)
  const grockConfig = {
    mcpServers: {
      [slugify(company.name)]: {
        url: mcpUrl,
      },
    },
  };
  const cursorConfigLegacy = grockConfig;

  const roleList = roles
    .map(
      (role) =>
        `<li><strong>${escapeHtml(role.title)}</strong> — ${escapeHtml(role.location)} <code>${escapeHtml(role.id)}</code></li>`,
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(company.name)} — Hiring MCP</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=IBM+Plex+Mono:wght@400;500&family=Source+Sans+3:wght@400;600&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #f3efe6;
      --ink: #1c1915;
      --muted: #5c564c;
      --accent: #0f5c4c;
      --panel: rgba(255, 252, 245, 0.72);
      --line: rgba(28, 25, 21, 0.12);
      --mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
      --sans: "Fraunces", "Iowan Old Style", Georgia, serif;
      --body: "Source Sans 3", "Segoe UI", sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: var(--ink);
      font-family: var(--body);
      background:
        radial-gradient(1200px 600px at 10% -10%, #d9e7df 0%, transparent 55%),
        radial-gradient(900px 500px at 100% 0%, #e7dcc8 0%, transparent 50%),
        linear-gradient(180deg, #f7f3ea 0%, #ebe4d7 100%);
      min-height: 100vh;
    }
    main {
      max-width: 920px;
      margin: 0 auto;
      padding: 4.5rem 1.25rem 5rem;
    }
    .brand {
      font-family: var(--sans);
      font-size: clamp(2.8rem, 8vw, 4.8rem);
      line-height: 0.95;
      letter-spacing: -0.03em;
      margin: 0 0 1rem;
    }
    .lede {
      font-size: 1.15rem;
      max-width: 38rem;
      color: var(--muted);
      margin: 0 0 2rem;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-bottom: 2.5rem;
    }
    button, a.button {
      appearance: none;
      border: 1px solid var(--ink);
      background: var(--ink);
      color: #f8f4ec;
      padding: 0.7rem 1rem;
      border-radius: 999px;
      font: 600 0.95rem var(--body);
      cursor: pointer;
      text-decoration: none;
    }
    a.button.secondary, button.secondary {
      background: transparent;
      color: var(--ink);
    }
    section {
      margin-top: 2.25rem;
      padding-top: 1.5rem;
      border-top: 1px solid var(--line);
    }
    h2 {
      font-family: var(--sans);
      font-size: 1.55rem;
      margin: 0 0 0.65rem;
    }
    p { color: var(--muted); line-height: 1.55; }
    pre {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 1rem 1.1rem;
      overflow: auto;
      font-family: var(--mono);
      font-size: 0.84rem;
      line-height: 1.45;
    }
    ul { padding-left: 1.1rem; color: var(--muted); }
    code { font-family: var(--mono); font-size: 0.9em; }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 0.75rem;
      align-items: center;
      margin-bottom: 0.4rem;
    }
    .toast {
      position: fixed;
      bottom: 1rem;
      right: 1rem;
      background: var(--accent);
      color: white;
      padding: 0.65rem 0.9rem;
      border-radius: 10px;
      opacity: 0;
      transform: translateY(8px);
      transition: 0.2s ease;
      pointer-events: none;
    }
    .toast.show { opacity: 1; transform: none; }
  </style>
</head>
<body>
  <main>
    <h1 class="brand">${escapeHtml(company.name)}</h1>
    <p class="lede">${escapeHtml(company.tagline)}. Apply through your own AI assistant via MCP — or email us if you prefer.</p>
    <div class="actions">
      <button type="button" data-copy="${escapeHtml(starterPrompt)}">Copy starter prompt</button>
      <a class="button secondary" href="/admin/applications">Open applications inbox</a>
      <a class="button secondary" href="mailto:${escapeHtml(company.hiringEmail)}?subject=${encodeURIComponent("Job application")}">Email ${escapeHtml(company.hiringEmail)}</a>
    </div>

    <section>
      <h2>Open roles</h2>
      ${roles.length ? `<ul>${roleList}</ul>` : "<p>No open roles right now.</p>"}
    </section>

    <section>
      <div class="row">
        <h2>Claude Desktop</h2>
        <button class="secondary" type="button" data-copy='${escapeHtml(JSON.stringify(claudeDesktop, null, 2))}'>Copy JSON</button>
      </div>
      <p>Add this to your Claude Desktop MCP config, then restart Claude.</p>
      <pre>${escapeHtml(JSON.stringify(claudeDesktop, null, 2))}</pre>
    </section>

    <section>
      <div class="row">
        <h2>Grock</h2>
        <button class="secondary" type="button" data-copy='${escapeHtml(JSON.stringify(grockConfig, null, 2))}'>Copy JSON</button>
      </div>
      <p>Add under MCP servers in Grock settings (Streamable HTTP URL). <em>Formerly labeled Cursor</em> — same JSON works in Cursor too.</p>
      <pre>${escapeHtml(JSON.stringify(grockConfig, null, 2))}</pre>
    </section>

    <section>
      <div class="row">
        <h2>Cursor <span style="font-size:0.65em;font-weight:500;color:var(--muted)">(legacy name)</span></h2>
        <button class="secondary" type="button" data-copy='${escapeHtml(JSON.stringify(cursorConfigLegacy, null, 2))}'>Copy JSON</button>
      </div>
      <p>Same config as Grock. Kept here so older docs/screenshots that say “Cursor” still match.</p>
      <pre>${escapeHtml(JSON.stringify(cursorConfigLegacy, null, 2))}</pre>
    </section>

    <section>
      <div class="row">
        <h2>Generic Streamable HTTP</h2>
        <button class="secondary" type="button" data-copy="${escapeHtml(mcpUrl)}">Copy URL</button>
      </div>
      <pre>${escapeHtml(mcpUrl)}</pre>
      <p>Privacy: ${escapeHtml(company.privacyPolicyUrl)} · Retention: ${company.retentionDays} days · Careers: <a href="${escapeHtml(company.careersUrl)}">${escapeHtml(company.careersUrl)}</a></p>
    </section>
  </main>
  <div class="toast" id="toast">Copied</div>
  <script>
    const toast = document.getElementById("toast");
    document.querySelectorAll("[data-copy]").forEach((el) => {
      el.addEventListener("click", async () => {
        await navigator.clipboard.writeText(el.getAttribute("data-copy") || "");
        toast.classList.add("show");
        setTimeout(() => toast.classList.remove("show"), 1200);
      });
    });
  </script>
</body>
</html>`;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "hiring-mcp";
}
