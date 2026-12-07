import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeRole } from "../fixtures/role.js";
import { callTool, connectMcpClient } from "../helpers/mcp.js";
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

describe("MCP tools surface", () => {
  beforeEach(async () => {
    await __resetSessionsForTests();
    const roles = [
      makeRole(),
      makeRole({
        id: "product-designer",
        title: "Product Designer",
        department: "Design",
        screening_questions: [
          { id: "q_craft", prompt: "Walk through a product surface." },
        ],
        challenge: {
          title: "Landing critique",
          prompt: "List three improvements.",
        },
      }),
    ];
    mockedGetRoleById.mockImplementation((id) => roles.find((r) => r.id === id));
    mockedGetOpenRoles.mockImplementation((filters) =>
      roles.filter((role) => {
        if (role.status !== "open") return false;
        if (filters?.department && role.department !== filters.department) return false;
        if (filters?.remote_only && !role.remote) return false;
        return true;
      }),
    );
  });

  afterEach(async () => {
    vi.clearAllMocks();
  });

  it("lists expected tools, resources, and the apply prompt", async () => {
    const { client, server } = await connectMcpClient();
    try {
      const tools = await client.listTools();
      const toolNames = tools.tools.map((t) => t.name).sort();
      expect(toolNames).toEqual(
        [
          "abandon_application",
          "answer_challenge",
          "answer_question",
          "check_application_status",
          "get_next_question",
          "get_role_details",
          "list_open_roles",
          "preview_application",
          "provide_applicant_info",
          "provide_cv",
          "start_application",
          "submit_application",
        ].sort(),
      );

      const resources = await client.listResources();
      expect(resources.resources.some((r) => r.uri.includes("company://"))).toBe(true);

      const prompts = await client.listPrompts();
      expect(prompts.prompts.map((p) => p.name)).toContain("apply-for-role");

      const prompt = await client.getPrompt({
        name: "apply-for-role",
        arguments: { role_id: "senior-fullstack" },
      });
      expect(prompt.messages[0]?.content).toMatchObject({
        type: "text",
      });
      expect(JSON.stringify(prompt.messages)).toContain("senior-fullstack");
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("lists open roles and keeps screening questions out of role details", async () => {
    const { client, server } = await connectMcpClient();
    try {
      const listed = await callTool(client, "list_open_roles", {
        department: "Engineering",
      });
      expect(listed.count).toBe(1);
      expect((listed.roles as Array<{ id: string }>)[0]?.id).toBe("senior-fullstack");

      const details = await callTool(client, "get_role_details", {
        role_id: "senior-fullstack",
      });
      expect(details.id).toBe("senior-fullstack");
      expect(details.screening_questions_locked).toBe(true);
      expect(details).not.toHaveProperty("screening_questions");
      expect(JSON.stringify(details)).not.toContain("q_stack");
    } finally {
      await client.close();
      await server.close();
    }
  });
});
