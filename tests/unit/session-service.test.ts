import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  answerChallenge,
  answerQuestion,
  beginApplication,
  buildPayloadFromSession,
  cancelApplication,
  getNextQuestion,
  saveApplicantInfo,
  saveCv,
} from "../../src/services/sessions.js";
import { __resetSessionsForTests } from "../../src/store/sessions.js";
import { SAMPLE_CV, SAMPLE_PROFILE, makeRole } from "../fixtures/role.js";

vi.mock("../../src/loaders/jobs.js", () => ({
  getRoleById: vi.fn(),
  getOpenRoles: vi.fn(),
  loadJobs: vi.fn(),
}));

vi.mock("../../src/loaders/company.js", () => ({
  loadCompanyConfig: vi.fn(() => ({
    name: "Northbeam Studio",
    tagline: "demo",
    careersUrl: "https://example.com/careers",
    mcpPublicUrl: "http://localhost:8787/mcp",
    hiringEmail: "hiring@example.com",
    privacyPolicyUrl: "https://example.com/privacy",
    retentionDays: 180,
    timezone: "UTC",
    departments: ["Engineering"],
  })),
}));

import { getRoleById } from "../../src/loaders/jobs.js";

const mockedGetRoleById = vi.mocked(getRoleById);

async function startReadySession() {
  const started = await beginApplication("senior-fullstack");
  expect(started.ok).toBe(true);
  if (!started.ok) throw new Error("failed to start");
  await saveApplicantInfo(started.session_id, SAMPLE_PROFILE);
  await saveCv(started.session_id, SAMPLE_CV);
  return started.session_id;
}

describe("session service", () => {
  beforeEach(async () => {
    await __resetSessionsForTests();
    mockedGetRoleById.mockReset();
    mockedGetRoleById.mockReturnValue(makeRole());
  });

  it("rejects unknown or closed roles on start", async () => {
    mockedGetRoleById.mockReturnValue(undefined);
    await expect(beginApplication("missing")).resolves.toMatchObject({ ok: false });

    mockedGetRoleById.mockReturnValue(makeRole({ status: "closed" }));
    await expect(beginApplication("senior-fullstack")).resolves.toMatchObject({
      ok: false,
    });
  });

  it("walks basics → CV → one question at a time → challenge → ready", async () => {
    const started = await beginApplication("senior-fullstack");
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.phase).toBe("basics");

    await expect(getNextQuestion(started.session_id)).resolves.toMatchObject({
      ok: false,
      phase: "basics",
    });

    await saveApplicantInfo(started.session_id, SAMPLE_PROFILE);
    await expect(getNextQuestion(started.session_id)).resolves.toMatchObject({
      ok: true,
      phase: "cv",
      step: { type: "cv" },
    });

    await saveCv(started.session_id, SAMPLE_CV);
    const q1 = await getNextQuestion(started.session_id);
    expect(q1).toMatchObject({
      ok: true,
      phase: "screening",
      step: {
        type: "screening_question",
        index: 1,
        total: 2,
        question: { id: "q_stack" },
      },
    });
    expect(JSON.stringify(q1)).not.toContain("q_agents");

    await expect(
      answerQuestion(started.session_id, "q_agents", "wrong order"),
    ).resolves.toMatchObject({ ok: false });

    await expect(
      answerQuestion(started.session_id, "q_stack", "Owned TypeScript services."),
    ).resolves.toMatchObject({ ok: true, saved_question_id: "q_stack" });

    await expect(getNextQuestion(started.session_id)).resolves.toMatchObject({
      ok: true,
      step: { question: { id: "q_agents" }, index: 2 },
    });
    await answerQuestion(started.session_id, "q_agents", "Use agents daily.");

    await expect(getNextQuestion(started.session_id)).resolves.toMatchObject({
      ok: true,
      phase: "challenge",
      step: { type: "challenge" },
    });
    await answerChallenge(started.session_id, "1) start 2) ask 3) submit");

    await expect(getNextQuestion(started.session_id)).resolves.toMatchObject({
      ok: true,
      phase: "ready_to_submit",
      step: { type: "ready_to_submit" },
    });

    const payload = await buildPayloadFromSession(started.session_id);
    expect(payload.ok).toBe(true);
    if (!payload.ok) return;
    expect(payload.payload.answers).toHaveLength(2);
    expect(payload.payload.challenge_response).toBe("1) start 2) ask 3) submit");
  });

  it("blocks challenge before screening is finished and rejects foreign question ids", async () => {
    const sessionId = await startReadySession();

    await expect(answerChallenge(sessionId, "not yet")).resolves.toMatchObject({
      ok: false,
    });
    await expect(answerQuestion(sessionId, "q_foreign", "nope")).resolves.toMatchObject({
      ok: false,
    });

    await answerQuestion(sessionId, "q_stack", "a");
    await answerQuestion(sessionId, "q_agents", "b");
    await answerChallenge(sessionId, "1) start 2) ask 3) submit");

    await expect(buildPayloadFromSession(sessionId)).resolves.toMatchObject({
      ok: true,
      payload: {
        role_id: "senior-fullstack",
        email: SAMPLE_PROFILE.email,
      },
    });
  });

  it("abandons sessions and reports unknown sessions as already gone", async () => {
    const started = await beginApplication("senior-fullstack");
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    await expect(cancelApplication(started.session_id)).resolves.toMatchObject({
      ok: true,
      abandoned: true,
    });
    await expect(getNextQuestion(started.session_id)).resolves.toMatchObject({
      ok: false,
      phase: "none",
    });
    await expect(cancelApplication("sess_missing")).resolves.toMatchObject({
      ok: true,
      abandoned: false,
    });
  });
});
