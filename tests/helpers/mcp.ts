import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createHireMcpServer } from "../../src/server.js";

export type McpToolResult = {
  content?: Array<{ type: string; text?: string }>;
  isError?: boolean;
};

export function textOf(result: McpToolResult): string {
  const block = result.content?.find((c) => c.type === "text");
  return block?.text ?? JSON.stringify(result);
}

export function parseTool(result: McpToolResult): Record<string, unknown> {
  return JSON.parse(textOf(result)) as Record<string, unknown>;
}

export async function connectMcpClient(name = "hire-mcp-test") {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createHireMcpServer();
  const client = new Client({ name, version: "0.1.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return { client, server };
}

export async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
) {
  return parseTool(
    (await client.callTool({ name, arguments: args })) as McpToolResult,
  );
}

export const SAMPLE_CV = [
  "# Integration Candidate",
  "",
  "## Summary",
  "Automated MCP integration CV for hire-mcp.",
  "",
  "## Experience",
  "- Built TypeScript MCP services",
  "- Shipped Hono HTTP apps",
].join("\n");

export async function completeApplyThroughReady(client: Client, opts: {
  roleId: string;
  email: string;
  fullName?: string;
}) {
  const started = await callTool(client, "start_application", { role_id: opts.roleId });
  if (!started.ok || typeof started.session_id !== "string") {
    throw new Error(`start_application failed: ${JSON.stringify(started)}`);
  }
  const sessionId = started.session_id;

  const profile = await callTool(client, "provide_applicant_info", {
    session_id: sessionId,
    full_name: opts.fullName ?? "Integration Candidate",
    email: opts.email,
    links: ["https://github.com/example"],
    summary: "Integration test candidate pitch for hire-mcp.",
    consent_accepted: true,
  });
  if (!profile.ok) {
    throw new Error(`provide_applicant_info failed: ${JSON.stringify(profile)}`);
  }

  for (;;) {
    const next = await callTool(client, "get_next_question", { session_id: sessionId });
    if (!next.ok) {
      throw new Error(`get_next_question failed: ${JSON.stringify(next)}`);
    }
    if ("screening_questions" in next) {
      throw new Error("full screening_questions list leaked");
    }

    const step = next.step as { type: string; question?: { id: string } };
    if (step.type === "cv") {
      await callTool(client, "provide_cv", {
        session_id: sessionId,
        cv_markdown: SAMPLE_CV,
      });
      continue;
    }
    if (step.type === "screening_question" && step.question) {
      await callTool(client, "answer_question", {
        session_id: sessionId,
        question_id: step.question.id,
        answer: `Integration answer for ${step.question.id}.`,
      });
      continue;
    }
    if (step.type === "challenge") {
      await callTool(client, "answer_challenge", {
        session_id: sessionId,
        challenge_response: "1) start 2) ask one question 3) submit",
      });
      continue;
    }
    if (step.type === "ready_to_submit") {
      return { sessionId, next };
    }
    throw new Error(`Unexpected step ${JSON.stringify(step)}`);
  }
}
