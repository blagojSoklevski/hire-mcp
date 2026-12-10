import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeRole } from "../fixtures/role.js";
import {
  callTool,
  completeApplyThroughReady,
  connectMcpClient,
} from "../helpers/mcp.js";
import { withTempApplicationsLog } from "../helpers/temp.js";
import { __resetSessionsForTests } from "../../src/store/sessions.js";

vi.mock("../../src/loaders/jobs.js", () => ({
  getRoleById: vi.fn(),
  getOpenRoles: vi.fn(),
  loadJobs: vi.fn(() => []),
  __resetJobsForTests: vi.fn(),
}));

import { getOpenRoles, getRoleById } from "../../src/loaders/jobs.js";

const mockedGetRoleById = vi.mocked(getRoleById);
const mockedGetOpenRoles = vi.mocked(getOpenRoles);

describe("MCP apply flow", () => {
  let tempLog: ReturnType<typeof withTempApplicationsLog>;

  beforeEach(async () => {
    await __resetSessionsForTests();
    tempLog = withTempApplicationsLog();
    delete process.env.WEBHOOK_URL;
    vi.spyOn(console, "error").mockImplementation(() => {});

    const roles = [
      makeRole(),
      makeRole({
        id: "product-designer",
        title: "Product Designer",
        department: "Design",
        screening_questions: [
          { id: "q_craft", prompt: "Walk through a product surface." },
          { id: "q_writing", prompt: "How do you approach hierarchy?" },
        ],
        challenge: {
          title: "Landing critique",
          prompt: "List three improvements.",
        },
      }),
    ];
    mockedGetRoleById.mockImplementation((id) => roles.find((r) => r.id === id));
    mockedGetOpenRoles.mockReturnValue(roles);
  });

  afterEach(() => {
    tempLog.restore();
    delete process.env.WEBHOOK_URL;
  });

  it("completes happy path submit + status lookup", async () => {
    const { client, server } = await connectMcpClient();
    const email = `happy+${Date.now()}@example.com`;
    try {
      const { sessionId } = await completeApplyThroughReady(client, {
        roleId: "senior-fullstack",
        email,
      });

      const preview = await callTool(client, "preview_application", {
        session_id: sessionId,
      });
      expect(preview.ok).toBe(true);

      const submitted = await callTool(client, "submit_application", {
        session_id: sessionId,
      });
      expect(submitted.ok).toBe(true);
      expect(typeof submitted.receipt_id).toBe("string");
      expect(submitted.sinks).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ sink: "console", ok: true }),
          expect.objectContaining({ sink: "file", ok: true }),
        ]),
      );

      const status = await callTool(client, "check_application_status", {
        receipt_id: submitted.receipt_id,
        email,
      });
      expect(status).toMatchObject({
        found: true,
        receipt_id: submitted.receipt_id,
        role_id: "senior-fullstack",
        status: "new",
      });
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("rejects wrong-order answers and keeps sessions isolated", async () => {
    const { client, server } = await connectMcpClient();
    try {
      const a = await callTool(client, "start_application", {
        role_id: "senior-fullstack",
      });
      const b = await callTool(client, "start_application", {
        role_id: "product-designer",
      });
      expect(a.ok && b.ok).toBe(true);
      const sessionA = String(a.session_id);
      const sessionB = String(b.session_id);
      expect(sessionA).not.toBe(sessionB);

      await callTool(client, "provide_applicant_info", {
        session_id: sessionA,
        full_name: "Candidate A",
        email: `a+${Date.now()}@example.com`,
        links: ["https://github.com/a"],
        summary: "Candidate A pitch",
        consent_accepted: true,
      });
      await callTool(client, "provide_applicant_info", {
        session_id: sessionB,
        full_name: "Candidate B",
        email: `b+${Date.now()}@example.com`,
        links: ["https://github.com/b"],
        summary: "Candidate B pitch",
        consent_accepted: true,
      });

      const cvMarkdown = "# Name\n\n## Summary\nEnough characters for a CV body here.\n";
      await callTool(client, "provide_cv", {
        session_id: sessionA,
        cv_markdown: cvMarkdown,
      });
      await callTool(client, "provide_cv", {
        session_id: sessionB,
        cv_markdown: cvMarkdown,
      });

      const nextA = await callTool(client, "get_next_question", {
        session_id: sessionA,
      });
      const nextB = await callTool(client, "get_next_question", {
        session_id: sessionB,
      });
      expect(nextA.role_id).toBe("senior-fullstack");
      expect(nextB.role_id).toBe("product-designer");
      expect((nextA.step as { question?: { id: string } }).question?.id).toBe("q_stack");
      expect((nextB.step as { question?: { id: string } }).question?.id).toBe("q_craft");

      const wrongOrder = await callTool(client, "answer_question", {
        session_id: sessionA,
        question_id: "q_agents",
        answer: "too soon",
      });
      expect(wrongOrder.ok).toBe(false);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("rejects duplicate submissions and supports abandon", async () => {
    const email = `dup+${Date.now()}@example.com`;
    const first = await connectMcpClient("first");
    try {
      const { sessionId } = await completeApplyThroughReady(first.client, {
        roleId: "senior-fullstack",
        email,
      });
      const submitted = await callTool(first.client, "submit_application", {
        session_id: sessionId,
      });
      expect(submitted.ok).toBe(true);
    } finally {
      await first.client.close();
      await first.server.close();
    }

    const second = await connectMcpClient("second");
    try {
      const { sessionId } = await completeApplyThroughReady(second.client, {
        roleId: "senior-fullstack",
        email,
      });
      const duplicate = await callTool(second.client, "submit_application", {
        session_id: sessionId,
      });
      expect(duplicate.ok).toBe(false);
      expect(duplicate.duplicate).toBe(true);
      expect(JSON.stringify(duplicate.issues)).not.toMatch(/app_/);

      const started = await callTool(second.client, "start_application", {
        role_id: "product-designer",
      });
      const abandoned = await callTool(second.client, "abandon_application", {
        session_id: started.session_id,
      });
      expect(abandoned).toMatchObject({ ok: true, abandoned: true });
      await expect(
        callTool(second.client, "get_next_question", {
          session_id: started.session_id,
        }),
      ).resolves.toMatchObject({ ok: false });
    } finally {
      await second.client.close();
      await second.server.close();
    }
  });
});
