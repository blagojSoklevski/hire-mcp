/**
 * Manual MCP smoke simulator for the gated, question-by-question apply flow.
 * Prefer `npm test` for the automated unit suite; use this for end-to-end smoke.
 *
 * Usage: npm run test:smoke
 * Optional: ROLE_ID=product-designer EMAIL=you@example.com npm run test:smoke
 * Concurrent check: CONCURRENT=1 npm run test:smoke
 */
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createHireMcpServer } from "../src/server.js";
import { loadCompanyConfig } from "../src/loaders/company.js";
import { getOpenRoles, getRoleById } from "../src/loaders/jobs.js";
import { __resetSessionsForTests } from "../src/store/sessions.js";

function textOf(result: { content?: Array<{ type: string; text?: string }> }): string {
  const block = result.content?.find((c) => c.type === "text");
  return block?.text ?? JSON.stringify(result);
}

function parse(result: { content?: Array<{ type: string; text?: string }> }) {
  return JSON.parse(textOf(result)) as Record<string, unknown>;
}

async function connectClient() {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createHireMcpServer();
  const client = new Client({ name: "hire-mcp-simulator", version: "0.1.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return { client, server };
}

async function runApplyFlow(opts: {
  roleId: string;
  email: string;
  fullName: string;
  label: string;
}) {
  const { client, server } = await connectClient();
  const role = getRoleById(opts.roleId);
  if (!role) throw new Error(`Role not found: ${opts.roleId}`);

  console.log(`\n[${opts.label}] Role: ${role.title} (${role.id})`);

  const started = parse(
    await client.callTool({
      name: "start_application",
      arguments: { role_id: role.id },
    }),
  );
  if (!started.ok || typeof started.session_id !== "string") {
    throw new Error(`[${opts.label}] start_application failed: ${JSON.stringify(started)}`);
  }
  const sessionId = started.session_id;
  console.log(`[${opts.label}] session_id=${sessionId}`);

  const profile = parse(
    await client.callTool({
      name: "provide_applicant_info",
      arguments: {
        session_id: sessionId,
        full_name: opts.fullName,
        email: opts.email,
        links: ["https://github.com/example"],
        summary: `Simulator bio for ${opts.label}.`,
        consent_accepted: true,
      },
    }),
  );
  if (!profile.ok) {
    throw new Error(`[${opts.label}] provide_applicant_info failed: ${JSON.stringify(profile)}`);
  }

  for (;;) {
    const next = parse(
      await client.callTool({
        name: "get_next_question",
        arguments: { session_id: sessionId },
      }),
    );
    if (!next.ok) {
      throw new Error(`[${opts.label}] get_next_question failed: ${JSON.stringify(next)}`);
    }
    if (next.session_id !== sessionId) {
      throw new Error(`[${opts.label}] session_id mismatch from get_next_question`);
    }
    if ("screening_questions" in next) {
      throw new Error(`[${opts.label}] full screening_questions list leaked`);
    }

    const step = next.step as { type: string; question?: { id: string } };
    if (step.type === "cv") {
      await client.callTool({
        name: "provide_cv",
        arguments: {
          session_id: sessionId,
          cv_markdown: [
            `# ${opts.fullName}`,
            "",
            "## Summary",
            `Simulator CV for ${opts.label}.`,
            "",
            "## Experience",
            "- Built MCP hiring intake tools",
            "- Shipped TypeScript services on Hono",
            "",
            "## Skills",
            "- TypeScript, MCP, product engineering",
          ].join("\n"),
        },
      });
      continue;
    }
    if (step.type === "screening_question" && step.question) {
      await client.callTool({
        name: "answer_question",
        arguments: {
          session_id: sessionId,
          question_id: step.question.id,
          answer: `Sample answer for ${step.question.id} (${opts.label}).`,
        },
      });
      continue;
    }
    if (step.type === "challenge") {
      await client.callTool({
        name: "answer_challenge",
        arguments: {
          session_id: sessionId,
          challenge_response: `Simulator challenge from ${opts.label}.`,
        },
      });
      continue;
    }
    if (step.type === "ready_to_submit") break;
    throw new Error(`[${opts.label}] Unexpected step ${JSON.stringify(step)}`);
  }

  const preview = parse(
    await client.callTool({
      name: "preview_application",
      arguments: { session_id: sessionId },
    }),
  );
  if (!preview.ok) {
    throw new Error(`[${opts.label}] preview failed: ${JSON.stringify(preview)}`);
  }

  const submitted = parse(
    await client.callTool({
      name: "submit_application",
      arguments: { session_id: sessionId },
    }),
  );
  if (!submitted.ok) {
    throw new Error(`[${opts.label}] submit failed: ${JSON.stringify(submitted)}`);
  }

  console.log(`[${opts.label}] receipt_id=${submitted.receipt_id}`);
  await client.close();
  await server.close();
  return { sessionId, receiptId: String(submitted.receipt_id) };
}

async function runConcurrentIsolation() {
  console.log("\n[concurrent] Starting two independent sessions…");
  const { client, server } = await connectClient();

  const a = parse(
    await client.callTool({
      name: "start_application",
      arguments: { role_id: "senior-fullstack" },
    }),
  );
  const b = parse(
    await client.callTool({
      name: "start_application",
      arguments: { role_id: "product-designer" },
    }),
  );
  if (!a.ok || !b.ok) throw new Error("concurrent start failed");
  const sessionA = String(a.session_id);
  const sessionB = String(b.session_id);
  if (sessionA === sessionB) throw new Error("session ids collided");

  await client.callTool({
    name: "provide_applicant_info",
    arguments: {
      session_id: sessionA,
      full_name: "Candidate A",
      email: `a+${Date.now()}@example.com`,
      links: ["https://github.com/a"],
      summary: "Candidate A pitch",
      consent_accepted: true,
    },
  });
  await client.callTool({
    name: "provide_applicant_info",
    arguments: {
      session_id: sessionB,
      full_name: "Candidate B",
      email: `b+${Date.now()}@example.com`,
      links: ["https://github.com/b"],
      summary: "Candidate B pitch",
      consent_accepted: true,
    },
  });

  const cvA = parse(
    await client.callTool({
      name: "get_next_question",
      arguments: { session_id: sessionA },
    }),
  );
  const cvB = parse(
    await client.callTool({
      name: "get_next_question",
      arguments: { session_id: sessionB },
    }),
  );
  if ((cvA.step as { type?: string })?.type !== "cv" || (cvB.step as { type?: string })?.type !== "cv") {
    throw new Error("expected CV step after basics for both sessions");
  }

  const sampleCv = (name: string) =>
    `# ${name}\n\n## Summary\nConcurrent isolation CV for ${name}.\n\n## Experience\n- MCP tooling\n`;

  await client.callTool({
    name: "provide_cv",
    arguments: { session_id: sessionA, cv_markdown: sampleCv("Candidate A") },
  });
  await client.callTool({
    name: "provide_cv",
    arguments: { session_id: sessionB, cv_markdown: sampleCv("Candidate B") },
  });

  const nextA = parse(
    await client.callTool({
      name: "get_next_question",
      arguments: { session_id: sessionA },
    }),
  );
  const nextB = parse(
    await client.callTool({
      name: "get_next_question",
      arguments: { session_id: sessionB },
    }),
  );

  const qA = (nextA.step as { question?: { id: string } })?.question?.id;
  const qB = (nextB.step as { question?: { id: string } })?.question?.id;
  if (!qA || !qB) throw new Error("expected screening questions for both sessions");
  if (nextA.role_id === nextB.role_id) {
    throw new Error("concurrent sessions clobbered role_id");
  }

  console.log(`[concurrent] A role=${nextA.role_id} q=${qA}`);
  console.log(`[concurrent] B role=${nextB.role_id} q=${qB}`);
  console.log("[concurrent] OK — sessions are isolated");

  await client.close();
  await server.close();
}

async function main() {
  process.env.HIRE_MCP_KV = "memory";
  await __resetSessionsForTests();
  const company = loadCompanyConfig();
  const roleId = process.env.ROLE_ID?.trim() || getOpenRoles()[0]?.id;
  if (!roleId) {
    console.error("No open roles found in jobs/.");
    process.exit(1);
  }

  const email = process.env.EMAIL?.trim() || "candidate@example.com";
  const uniqueEmail = email.includes("+")
    ? email
    : email.replace("@", `+sim${Date.now()}@`);

  console.log(`\n[simulate] Company: ${company.name}`);

  if (process.env.CONCURRENT === "1") {
    await runConcurrentIsolation();
  }

  await runApplyFlow({
    roleId,
    email: uniqueEmail,
    fullName: "Simulated Candidate",
    label: "simulate",
  });

  // Always run a quick two-session isolation check after the happy path.
  await __resetSessionsForTests();
  await runConcurrentIsolation();

  console.log("\n[simulate] Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
