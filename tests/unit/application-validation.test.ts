import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApplicationPayloadInput } from "../../src/schemas.js";
import { checkStatus, validateApplicationDraft } from "../../src/services/applications.js";
import { __resetKvForTests } from "../../src/store/kv.js";
import { saveReceipt } from "../../src/store/receipts.js";
import { SAMPLE_CV, makeRole } from "../fixtures/role.js";

vi.mock("../../src/loaders/jobs.js", () => ({
  getRoleById: vi.fn(),
  getOpenRoles: vi.fn(),
  loadJobs: vi.fn(),
}));

import { getRoleById } from "../../src/loaders/jobs.js";

const mockedGetRoleById = vi.mocked(getRoleById);

function validDraft(
  overrides: Partial<ApplicationPayloadInput> = {},
): ApplicationPayloadInput {
  return {
    role_id: "senior-fullstack",
    full_name: "Jane Doe",
    email: "jane@example.com",
    links: ["https://github.com/jane"],
    summary: "Builder of MCP services",
    cv_markdown: SAMPLE_CV,
    answers: [
      { question_id: "q_stack", answer: "Owned a TypeScript MCP service." },
      { question_id: "q_agents", answer: "Use agents for intake scaffolding." },
    ],
    challenge_response: "1) start 2) questions 3) submit",
    consent_accepted: true,
    ...overrides,
  };
}

describe("application validation", () => {
  beforeEach(async () => {
    await __resetKvForTests();
    mockedGetRoleById.mockReset();
    mockedGetRoleById.mockReturnValue(makeRole());
  });

  it("accepts a complete draft", () => {
    const result = validateApplicationDraft(validDraft());
    expect(result).toEqual({ ok: true, issues: [], warnings: [] });
  });

  it("flags closed roles, short CVs, missing answers, and missing challenge", () => {
    mockedGetRoleById.mockReturnValue(makeRole({ status: "closed" }));
    expect(validateApplicationDraft(validDraft()).issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "role_id" }),
      ]),
    );

    mockedGetRoleById.mockReturnValue(makeRole());
    const incomplete = validateApplicationDraft(
      validDraft({
        cv_markdown: "too short",
        answers: [{ question_id: "q_stack", answer: "only one" }],
        challenge_response: "",
      }),
    );
    expect(incomplete.ok).toBe(false);
    expect(incomplete.issues.map((i) => i.field).sort()).toEqual([
      "answers",
      "challenge_response",
      "cv_markdown",
    ]);
  });

  it("warns when summary is near the character limit", () => {
    const result = validateApplicationDraft(
      validDraft({ summary: "x".repeat(1801) }),
    );
    expect(result.ok).toBe(true);
    expect(result.warnings).toEqual([
      expect.objectContaining({ field: "summary" }),
    ]);
  });

  it("looks up status by receipt id + email", async () => {
    await saveReceipt({
      receipt_id: "app_42",
      role_id: "senior-fullstack",
      email: "jane@example.com",
      submitted_at: "2026-01-01T00:00:00.000Z",
      next_steps: "We received it",
    });

    await expect(checkStatus("app_42", "JANE@example.com")).resolves.toEqual({
      found: true,
      receipt_id: "app_42",
      role_id: "senior-fullstack",
      submitted_at: "2026-01-01T00:00:00.000Z",
      status: "received",
    });
    await expect(checkStatus("app_42", "other@example.com")).resolves.toMatchObject({
      found: false,
    });
  });
});
