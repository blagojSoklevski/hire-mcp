import { loadCompanyConfig } from "../loaders/company.js";
import { getRoleById } from "../loaders/jobs.js";
import {
  abandonSession,
  requireSession,
  requireUnlockedSession,
  saveChallengeResponse,
  saveScreeningAnswer,
  saveSessionCv,
  setSessionProfile,
  startSession,
  type ApplicantProfile,
} from "../store/sessions.js";

const REQUIRED_PROFILE_FIELDS = [
  "full_name",
  "email",
  "summary",
  "links",
  "consent_accepted",
] as const;

const CV_PROMPT =
  "Paste your full CV/resume as plain Markdown text only (use headings, bullets, and links). Do not upload a file or paste binary/PDF content — Markdown text only.";

function passSessionId(sessionId: string): string {
  return `Always pass session_id="${sessionId}" on every follow-up tool call.`;
}

export async function beginApplication(roleId: string) {
  const role = getRoleById(roleId);
  if (!role || role.status !== "open") {
    return {
      ok: false as const,
      error: `No open role found for id "${roleId}".`,
    };
  }

  const session = await startSession(roleId);
  const company = loadCompanyConfig();

  return {
    ok: true as const,
    session_id: session.session_id,
    role_id: role.id,
    role_title: role.title,
    phase: "basics" as const,
    ask_candidate_for: {
      full_name: "Full name",
      email: "Email",
      summary: "Short summary / pitch",
      links: "Optional but recommended links (GitHub, LinkedIn, portfolio)",
      consent_accepted: `Confirm acceptance of the privacy policy (${company.privacyPolicyUrl}; retention ${company.retentionDays} days)`,
    },
    required_before_questions: [...REQUIRED_PROFILE_FIELDS, "cv_markdown"],
    privacy_policy_url: company.privacyPolicyUrl,
    retention_days: company.retentionDays,
    important:
      "Ask ONLY for basics now. Do not ask for the CV yet, and do not mention screening questions or challenges.",
    next_step: `${passSessionId(session.session_id)} Collect basics, then call provide_applicant_info with this session_id.`,
  };
}

export async function saveApplicantInfo(sessionId: string, profile: ApplicantProfile) {
  const saved = await setSessionProfile(sessionId, profile);
  if (!saved.ok) {
    return {
      ok: false as const,
      error: "Unknown or expired session_id. Call start_application again.",
    };
  }

  const role = getRoleById(saved.session.role_id);
  return {
    ok: true as const,
    session_id: saved.session.session_id,
    role_id: saved.session.role_id,
    role_title: role?.title ?? saved.session.role_id,
    phase: "cv" as const,
    questions_unlocked: false,
    important:
      "Basics are done. Next: ask for the CV as plain Markdown text, then call provide_cv. Do not start screening questions yet.",
    next_step: `${passSessionId(saved.session.session_id)} Call get_next_question (expect the CV step), then provide_cv.`,
  };
}

export async function saveCv(sessionId: string, cvMarkdown: string) {
  const saved = await saveSessionCv(sessionId, cvMarkdown);
  if (!saved.ok) {
    if (saved.reason === "no_session") {
      return {
        ok: false as const,
        error: "Unknown or expired session_id. Call start_application again.",
      };
    }
    return {
      ok: false as const,
      error: "Finish basics via provide_applicant_info before providing a CV.",
      phase: "basics" as const,
    };
  }

  return {
    ok: true as const,
    session_id: saved.session.session_id,
    role_id: saved.session.role_id,
    phase: "screening" as const,
    questions_unlocked: true,
    cv_chars: saved.session.cv_markdown?.length ?? 0,
    important:
      "CV saved. Call get_next_question with this session_id and ask the candidate ONLY that one screening question.",
    next_step: `${passSessionId(saved.session.session_id)} Call get_next_question now.`,
  };
}

/**
 * Returns exactly one next item: CV request, a screening question, the challenge, or ready-to-submit.
 * Never returns the full question list.
 */
export async function getNextQuestion(sessionId: string) {
  const found = await requireSession(sessionId);
  if (!found.ok) {
    return {
      ok: false as const,
      error: "Unknown or expired session_id. Call start_application first.",
      phase: "none" as const,
    };
  }

  if (!found.session.profile) {
    return {
      ok: false as const,
      error: "Finish basics first via provide_applicant_info before any CV or screening questions.",
      phase: "basics" as const,
      session_id: found.session.session_id,
      required_before_questions: [...REQUIRED_PROFILE_FIELDS, "cv_markdown"],
      active_role_id: found.session.role_id,
    };
  }

  if (!found.session.cv_markdown?.trim()) {
    return {
      ok: true as const,
      phase: "cv" as const,
      session_id: found.session.session_id,
      role_id: found.session.role_id,
      step: {
        type: "cv" as const,
        prompt: CV_PROMPT,
        format: "markdown" as const,
      },
      instruction: `${passSessionId(found.session.session_id)} Ask ONLY for the CV as Markdown. Then call provide_cv({ session_id, cv_markdown }).`,
    };
  }

  const gate = await requireUnlockedSession(sessionId);
  if (!gate.ok) {
    return {
      ok: false as const,
      error: "Session is not ready for screening. Call provide_cv first.",
      phase: "cv" as const,
      session_id: found.session.session_id,
    };
  }

  const role = getRoleById(gate.session.role_id);
  if (!role || role.status !== "open") {
    return {
      ok: false as const,
      error: `Active role "${gate.session.role_id}" is no longer open.`,
      session_id: gate.session.session_id,
    };
  }

  const answered = new Set(gate.session.answers.map((a) => a.question_id));
  const remaining = role.screening_questions.filter((q) => !answered.has(q.id));

  if (remaining.length > 0) {
    const question = remaining[0]!;
    const index = role.screening_questions.findIndex((q) => q.id === question.id) + 1;
    return {
      ok: true as const,
      phase: "screening" as const,
      session_id: gate.session.session_id,
      role_id: role.id,
      step: {
        type: "screening_question" as const,
        index,
        total: role.screening_questions.length,
        question,
      },
      instruction: `${passSessionId(gate.session.session_id)} Ask ONLY this one question. Then call answer_question with session_id + question_id + answer.`,
    };
  }

  if (role.challenge && !gate.session.challenge_response?.trim()) {
    return {
      ok: true as const,
      phase: "challenge" as const,
      session_id: gate.session.session_id,
      role_id: role.id,
      step: {
        type: "challenge" as const,
        challenge: role.challenge,
      },
      instruction: `${passSessionId(gate.session.session_id)} Ask only for this challenge response, then call answer_challenge.`,
    };
  }

  return {
    ok: true as const,
    phase: "ready_to_submit" as const,
    session_id: gate.session.session_id,
    role_id: role.id,
    role_title: role.title,
    step: { type: "ready_to_submit" as const },
    instruction: `${passSessionId(gate.session.session_id)} Call preview_application then submit_application with this session_id.`,
  };
}

export async function answerQuestion(sessionId: string, questionId: string, answer: string) {
  const gate = await requireUnlockedSession(sessionId);
  if (!gate.ok) {
    return {
      ok: false as const,
      error:
        gate.reason === "cv_incomplete"
          ? "Provide the CV via provide_cv before answering screening questions."
          : "Unknown session or basics incomplete. Call start_application / provide_applicant_info.",
    };
  }

  const role = getRoleById(gate.session.role_id);
  if (!role) {
    return { ok: false as const, error: "Active role not found." };
  }

  const expected = role.screening_questions.find((q) => q.id === questionId);
  if (!expected) {
    return {
      ok: false as const,
      error: `Unknown question_id "${questionId}" for this role.`,
      session_id: gate.session.session_id,
    };
  }

  const answered = new Set(gate.session.answers.map((a) => a.question_id));
  const nextUnanswered = role.screening_questions.find((q) => !answered.has(q.id));
  if (!nextUnanswered || nextUnanswered.id !== questionId) {
    return {
      ok: false as const,
      session_id: gate.session.session_id,
      error: nextUnanswered
        ? `Out of order. Current question is "${nextUnanswered.id}". Call get_next_question.`
        : "All screening questions are already answered. Call get_next_question.",
    };
  }

  await saveScreeningAnswer(sessionId, questionId, answer);
  return {
    ok: true as const,
    session_id: gate.session.session_id,
    saved_question_id: questionId,
    instruction: `${passSessionId(gate.session.session_id)} Answer saved. Call get_next_question for the single next step.`,
    next_step: "get_next_question",
  };
}

export async function answerChallenge(sessionId: string, response: string) {
  const gate = await requireUnlockedSession(sessionId);
  if (!gate.ok) {
    return {
      ok: false as const,
      error:
        gate.reason === "cv_incomplete"
          ? "Provide the CV via provide_cv before the challenge."
          : "Unknown session or basics incomplete.",
    };
  }

  const role = getRoleById(gate.session.role_id);
  if (!role?.challenge) {
    return {
      ok: false as const,
      session_id: gate.session.session_id,
      error: "This role has no challenge step.",
    };
  }

  const answered = new Set(gate.session.answers.map((a) => a.question_id));
  const remaining = role.screening_questions.filter((q) => !answered.has(q.id));
  if (remaining.length > 0) {
    return {
      ok: false as const,
      session_id: gate.session.session_id,
      error: "Finish screening questions before the challenge. Call get_next_question.",
    };
  }

  await saveChallengeResponse(sessionId, response);
  return {
    ok: true as const,
    session_id: gate.session.session_id,
    saved: "challenge_response" as const,
    instruction: `${passSessionId(gate.session.session_id)} Challenge saved. Call get_next_question (expect ready_to_submit), then preview/submit.`,
    next_step: "get_next_question",
  };
}

export async function cancelApplication(sessionId: string) {
  const found = await requireSession(sessionId);
  if (!found.ok) {
    return {
      ok: true as const,
      abandoned: false,
      message: "No matching session to abandon (unknown or already expired).",
    };
  }
  const prev = await abandonSession(sessionId);
  return {
    ok: true as const,
    abandoned: true,
    session_id: prev?.session_id ?? sessionId,
    role_id: prev?.role_id,
    message: "Application session abandoned. Call start_application to begin again.",
  };
}

export async function buildPayloadFromSession(sessionId: string): Promise<
  | { ok: true; payload: import("../schemas.js").ApplicationPayloadInput }
  | { ok: false; error: string }
> {
  const gate = await requireUnlockedSession(sessionId);
  if (!gate.ok) {
    return {
      ok: false,
      error:
        gate.reason === "no_session"
          ? "Unknown or expired session_id."
          : gate.reason === "cv_incomplete"
            ? "CV missing. Call get_next_question / provide_cv first."
            : "Session basics incomplete. Call provide_applicant_info first.",
    };
  }
  if (!gate.session.profile) {
    return {
      ok: false,
      error: "Session basics incomplete. Call provide_applicant_info first.",
    };
  }
  if (!gate.session.cv_markdown?.trim()) {
    return {
      ok: false,
      error: "CV missing. Call get_next_question / provide_cv first.",
    };
  }

  const role = getRoleById(gate.session.role_id);
  if (!role) return { ok: false, error: "Active role not found." };

  const answered = new Set(gate.session.answers.map((a) => a.question_id));
  for (const q of role.screening_questions) {
    if (!answered.has(q.id)) {
      return {
        ok: false,
        error: `Missing answer for "${q.id}". Call get_next_question and continue one-by-one.`,
      };
    }
  }

  if (role.challenge && !gate.session.challenge_response?.trim()) {
    return {
      ok: false,
      error: "Challenge response missing. Call get_next_question / answer_challenge.",
    };
  }

  const profile = gate.session.profile;
  return {
    ok: true,
    payload: {
      role_id: gate.session.role_id,
      full_name: profile.full_name,
      email: profile.email,
      links: profile.links,
      summary: profile.summary,
      cv_markdown: gate.session.cv_markdown,
      answers: gate.session.answers,
      challenge_response: gate.session.challenge_response,
      consent_accepted: true,
    },
  };
}
