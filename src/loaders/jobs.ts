import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { embeddedJobs, embeddedQuestions } from "../embedded-content.js";
import { EXAMPLES_QUESTIONS_DIR, JOBS_DIR, PRIVATE_QUESTIONS_DIR } from "../paths.js";
import type { JobRole, ScreeningQuestion, RoleChallenge } from "../types.js";

let cached: JobRole[] | null = null;

function asQuestions(value: unknown): ScreeningQuestion[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const q = item as Record<string, unknown>;
      if (typeof q.id !== "string" || typeof q.prompt !== "string") return null;
      return { id: q.id, prompt: q.prompt };
    })
    .filter((q): q is ScreeningQuestion => q !== null);
}

function asChallenge(value: unknown): RoleChallenge | undefined {
  if (!value || typeof value !== "object") return undefined;
  const c = value as Record<string, unknown>;
  if (typeof c.title !== "string" || typeof c.prompt !== "string") return undefined;
  return { title: c.title, prompt: c.prompt };
}

function readAssessmentFile(file: string): {
  screening_questions: ScreeningQuestion[];
  challenge?: RoleChallenge;
} | null {
  try {
    if (!existsSync(file)) return null;
    const data = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    return {
      screening_questions: asQuestions(data.screening_questions),
      challenge: asChallenge(data.challenge),
    };
  } catch {
    return null;
  }
}

function loadPrivateAssessment(roleId: string): {
  screening_questions: ScreeningQuestion[];
  challenge?: RoleChallenge;
} {
  // Prefer deploy-local private questions, then tracked examples, then embedded bundle.
  const fromPrivate = readAssessmentFile(path.join(PRIVATE_QUESTIONS_DIR, `${roleId}.json`));
  if (fromPrivate) return fromPrivate;

  const fromExamples = readAssessmentFile(path.join(EXAMPLES_QUESTIONS_DIR, `${roleId}.json`));
  if (fromExamples) return fromExamples;

  const embedded = embeddedQuestions[roleId as keyof typeof embeddedQuestions] as
    | Record<string, unknown>
    | undefined;
  if (!embedded) return { screening_questions: [] };
  return {
    screening_questions: asQuestions(embedded.screening_questions),
    challenge: asChallenge(embedded.challenge),
  };
}

function roleFromMarkdown(raw: string, sourcePath: string): JobRole | null {
  const parsed = matter(raw);
  const d = parsed.data as Record<string, unknown>;
  if (typeof d.id !== "string" || typeof d.title !== "string") return null;

  const assessment = loadPrivateAssessment(d.id);
  return {
    id: d.id,
    title: d.title,
    department: typeof d.department === "string" ? d.department : "General",
    location: typeof d.location === "string" ? d.location : "Unspecified",
    employment_type: typeof d.employment_type === "string" ? d.employment_type : "full-time",
    remote: Boolean(d.remote),
    status: d.status === "closed" ? "closed" : "open",
    summary: typeof d.summary === "string" ? d.summary : "",
    compensation: typeof d.compensation === "string" ? d.compensation : undefined,
    screening_questions: assessment.screening_questions,
    challenge: assessment.challenge,
    body: parsed.content.trim(),
    sourcePath,
  };
}

function loadJobsFromEmbedded(): JobRole[] {
  const roles: JobRole[] = [];
  for (const job of embeddedJobs) {
    const role = roleFromMarkdown(job.raw, `embedded:${job.file}`);
    if (role) roles.push(role);
  }
  return roles.sort((a, b) => a.title.localeCompare(b.title));
}

export function loadJobs(force = false): JobRole[] {
  if (cached && !force) return cached;

  try {
    const files = readdirSync(JOBS_DIR).filter((f) => f.endsWith(".md") || f.endsWith(".json"));
    const roles: JobRole[] = [];

    for (const file of files) {
      const sourcePath = path.join(JOBS_DIR, file);
      const raw = readFileSync(sourcePath, "utf8");

      if (file.endsWith(".json")) {
        const data = JSON.parse(raw) as Partial<JobRole>;
        if (!data.id || !data.title) continue;
        const assessment = loadPrivateAssessment(data.id);
        roles.push({
          id: data.id,
          title: data.title,
          department: data.department ?? "General",
          location: data.location ?? "Unspecified",
          employment_type: data.employment_type ?? "full-time",
          remote: Boolean(data.remote),
          status: data.status === "closed" ? "closed" : "open",
          summary: data.summary ?? "",
          compensation: data.compensation,
          screening_questions: assessment.screening_questions,
          challenge: assessment.challenge,
          body: data.body ?? "",
          sourcePath,
        });
        continue;
      }

      const role = roleFromMarkdown(raw, sourcePath);
      if (role) roles.push(role);
    }

    cached = roles.sort((a, b) => a.title.localeCompare(b.title));
  } catch {
    cached = loadJobsFromEmbedded();
  }

  return cached;
}

export function getOpenRoles(filters?: {
  department?: string;
  location?: string;
  remote_only?: boolean;
}): JobRole[] {
  return loadJobs().filter((role) => {
    if (role.status !== "open") return false;
    if (filters?.department && role.department.toLowerCase() !== filters.department.toLowerCase()) {
      return false;
    }
    if (filters?.location && !role.location.toLowerCase().includes(filters.location.toLowerCase())) {
      return false;
    }
    if (filters?.remote_only && !role.remote) return false;
    return true;
  });
}

export function getRoleById(roleId: string): JobRole | undefined {
  return loadJobs().find((role) => role.id === roleId);
}

/** Test helper — do not use in production paths. */
export function __resetJobsForTests(): void {
  cached = null;
}
