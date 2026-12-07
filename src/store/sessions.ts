import { randomUUID } from "node:crypto";
import type { ApplicationAnswer } from "../types.js";
import { getKvStore, __resetKvForTests } from "./kv.js";

export interface ApplicantProfile {
  full_name: string;
  email: string;
  links: string[];
  summary: string;
  consent_accepted: true;
}

export interface ApplicationSession {
  session_id: string;
  role_id: string;
  started_at: string;
  last_seen_at: string;
  profile?: ApplicantProfile;
  /** Plain-Markdown CV collected after basics, before screening. */
  cv_markdown?: string;
  questions_unlocked: boolean;
  answers: ApplicationAnswer[];
  challenge_response?: string;
}

const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000;
const KEY_PREFIX = "hire:session:";

function ttlMs(): number {
  return Number(process.env.SESSION_TTL_MS ?? DEFAULT_TTL_MS);
}

function ttlSeconds(): number {
  return Math.max(60, Math.ceil(ttlMs() / 1000));
}

function sessionKey(sessionId: string): string {
  return `${KEY_PREFIX}${sessionId}`;
}

async function writeSession(session: ApplicationSession): Promise<ApplicationSession> {
  await getKvStore().setJson(sessionKey(session.session_id), session, ttlSeconds());
  return session;
}

function touchFields(session: ApplicationSession): ApplicationSession {
  return { ...session, last_seen_at: new Date().toISOString() };
}

export async function getSession(sessionId: string): Promise<ApplicationSession | undefined> {
  const session = await getKvStore().getJson<ApplicationSession>(sessionKey(sessionId));
  if (!session) return undefined;
  return writeSession(touchFields(session));
}

export async function startSession(roleId: string): Promise<ApplicationSession> {
  const now = new Date().toISOString();
  const session: ApplicationSession = {
    session_id: `sess_${randomUUID()}`,
    role_id: roleId,
    started_at: now,
    last_seen_at: now,
    questions_unlocked: false,
    answers: [],
  };
  return writeSession(session);
}

export async function abandonSession(
  sessionId: string,
): Promise<ApplicationSession | undefined> {
  const prev = await getKvStore().getJson<ApplicationSession>(sessionKey(sessionId));
  if (prev) await getKvStore().del(sessionKey(sessionId));
  return prev ?? undefined;
}

export async function setSessionProfile(
  sessionId: string,
  profile: ApplicantProfile,
): Promise<{ ok: true; session: ApplicationSession } | { ok: false; reason: "no_session" }> {
  const current = await getSession(sessionId);
  if (!current) return { ok: false, reason: "no_session" };
  // Basics only — CV + screening unlock happen in saveSessionCv.
  const session = await writeSession(
    touchFields({
      ...current,
      profile,
      questions_unlocked: Boolean(current.cv_markdown?.trim()),
    }),
  );
  return { ok: true, session };
}

export async function saveSessionCv(
  sessionId: string,
  cvMarkdown: string,
): Promise<{ ok: true; session: ApplicationSession } | { ok: false; reason: "no_session" | "no_profile" }> {
  const current = await getSession(sessionId);
  if (!current) return { ok: false, reason: "no_session" };
  if (!current.profile) return { ok: false, reason: "no_profile" };
  const session = await writeSession(
    touchFields({
      ...current,
      cv_markdown: cvMarkdown,
      questions_unlocked: true,
    }),
  );
  return { ok: true, session };
}

export async function saveScreeningAnswer(
  sessionId: string,
  questionId: string,
  answer: string,
): Promise<{ ok: true; session: ApplicationSession } | { ok: false; reason: "no_session" }> {
  const current = await getSession(sessionId);
  if (!current) return { ok: false, reason: "no_session" };
  const others = current.answers.filter((a) => a.question_id !== questionId);
  const session = await writeSession(
    touchFields({
      ...current,
      answers: [...others, { question_id: questionId, answer }],
    }),
  );
  return { ok: true, session };
}

export async function saveChallengeResponse(
  sessionId: string,
  response: string,
): Promise<{ ok: true; session: ApplicationSession } | { ok: false; reason: "no_session" }> {
  const current = await getSession(sessionId);
  if (!current) return { ok: false, reason: "no_session" };
  const session = await writeSession(
    touchFields({ ...current, challenge_response: response }),
  );
  return { ok: true, session };
}

export async function clearSession(sessionId: string): Promise<void> {
  await getKvStore().del(sessionKey(sessionId));
}

export async function requireSession(sessionId: string): Promise<
  | { ok: true; session: ApplicationSession }
  | { ok: false; reason: "no_session" }
> {
  const session = await getSession(sessionId);
  if (!session) return { ok: false, reason: "no_session" };
  return { ok: true, session };
}

export async function requireUnlockedSession(sessionId: string): Promise<
  | { ok: true; session: ApplicationSession }
  | {
      ok: false;
      reason: "no_session" | "profile_incomplete" | "cv_incomplete";
      session?: ApplicationSession;
    }
> {
  const found = await requireSession(sessionId);
  if (!found.ok) return found;
  if (!found.session.profile) {
    return { ok: false, reason: "profile_incomplete", session: found.session };
  }
  if (!found.session.cv_markdown?.trim() || !found.session.questions_unlocked) {
    return { ok: false, reason: "cv_incomplete", session: found.session };
  }
  return { ok: true, session: found.session };
}

/** Test helper — do not use in production paths. */
export async function __resetSessionsForTests(): Promise<void> {
  await __resetKvForTests();
}
