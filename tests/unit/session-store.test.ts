import { beforeEach, describe, expect, it } from "vitest";
import {
  __resetSessionsForTests,
  requireUnlockedSession,
  saveScreeningAnswer,
  saveSessionCv,
  setSessionProfile,
  startSession,
} from "../../src/store/sessions.js";
import { SAMPLE_CV, SAMPLE_PROFILE } from "../fixtures/role.js";

describe("session store", () => {
  beforeEach(async () => {
    await __resetSessionsForTests();
  });

  it("starts locked sessions and unlocks only after profile + CV", async () => {
    const session = await startSession("senior-fullstack");
    expect(session.questions_unlocked).toBe(false);
    expect(session.answers).toEqual([]);

    await expect(requireUnlockedSession(session.session_id)).resolves.toMatchObject({
      ok: false,
      reason: "profile_incomplete",
    });

    const profiled = await setSessionProfile(session.session_id, SAMPLE_PROFILE);
    expect(profiled.ok).toBe(true);
    if (!profiled.ok) return;
    expect(profiled.session.questions_unlocked).toBe(false);

    await expect(requireUnlockedSession(session.session_id)).resolves.toMatchObject({
      ok: false,
      reason: "cv_incomplete",
    });

    const withCv = await saveSessionCv(session.session_id, SAMPLE_CV);
    expect(withCv.ok).toBe(true);
    if (!withCv.ok) return;
    expect(withCv.session.questions_unlocked).toBe(true);

    await expect(requireUnlockedSession(session.session_id)).resolves.toMatchObject({
      ok: true,
    });
  });

  it("replaces answers for the same question id", async () => {
    const session = await startSession("senior-fullstack");
    await setSessionProfile(session.session_id, SAMPLE_PROFILE);
    await saveSessionCv(session.session_id, SAMPLE_CV);

    await saveScreeningAnswer(session.session_id, "q_stack", "first");
    const second = await saveScreeningAnswer(session.session_id, "q_stack", "second");
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.session.answers).toEqual([{ question_id: "q_stack", answer: "second" }]);
  });

  it("rejects CV before profile", async () => {
    const session = await startSession("senior-fullstack");
    await expect(saveSessionCv(session.session_id, SAMPLE_CV)).resolves.toEqual({
      ok: false,
      reason: "no_profile",
    });
  });
});
