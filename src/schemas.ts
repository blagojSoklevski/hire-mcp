import * as z from "zod/v4";

export const sessionIdSchema = z
  .string()
  .min(1)
  .max(80)
  .describe("Session id returned by start_application — required on every follow-up tool call");

export const listOpenRolesInputSchema = z.object({
  department: z.string().min(1).max(80).optional().describe("Filter by department name"),
  location: z.string().min(1).max(120).optional().describe("Substring match against location"),
  remote_only: z.boolean().optional().describe("If true, only return remote roles"),
});

export const getRoleDetailsInputSchema = z.object({
  role_id: z.string().min(1).max(80).describe("Role id from list_open_roles"),
});

export const startApplicationInputSchema = z.object({
  role_id: z
    .string()
    .min(1)
    .max(80)
    .describe("Role to apply for. Creates an isolated session_id for this candidate."),
});

export const provideApplicantInfoInputSchema = z.object({
  session_id: sessionIdSchema,
  full_name: z.string().min(1).max(120),
  email: z.email().max(254),
  links: z
    .array(z.url().refine((u) => /^https?:\/\//i.test(u), "Only http(s) links are allowed"))
    .max(5)
    .default([])
    .describe("GitHub, LinkedIn, portfolio, or personal site URLs (optional but recommended)"),
  summary: z.string().min(1).max(2000),
  consent_accepted: z
    .literal(true)
    .describe("Must be true after candidate accepts the privacy policy"),
});

export const provideCvInputSchema = z.object({
  session_id: sessionIdSchema,
  cv_markdown: z
    .string()
    .min(40)
    .max(30_000)
    .describe(
      "Full CV/resume as plain Markdown text only (headings, bullets, links). Do not send a file or binary.",
    ),
});

export const getNextQuestionInputSchema = z.object({
  session_id: sessionIdSchema,
});

export const answerQuestionInputSchema = z.object({
  session_id: sessionIdSchema,
  question_id: z.string().min(1).max(80),
  answer: z.string().min(1).max(2000),
});

export const answerChallengeInputSchema = z.object({
  session_id: sessionIdSchema,
  challenge_response: z.string().min(1).max(5000),
});

export const abandonApplicationInputSchema = z.object({
  session_id: sessionIdSchema,
});

export const applicationAnswerSchema = z.object({
  question_id: z.string().min(1).max(80),
  answer: z.string().min(1).max(2000),
});

export const applicationPayloadSchema = z.object({
  session_id: sessionIdSchema,
  role_id: z.string().min(1).max(80).optional(),
  full_name: z.string().min(1).max(120).optional(),
  email: z.email().max(254).optional(),
  links: z.array(z.url()).max(5).optional(),
  summary: z.string().min(1).max(2000).optional(),
  cv_markdown: z.string().min(40).max(30_000).optional(),
  answers: z.array(applicationAnswerSchema).max(20).optional(),
  challenge_response: z.string().max(5000).optional(),
  consent_accepted: z.literal(true).optional(),
});

export const previewApplicationInputSchema = applicationPayloadSchema;
export const submitApplicationInputSchema = applicationPayloadSchema;

export const checkApplicationStatusInputSchema = z.object({
  receipt_id: z.string().min(1).max(80),
  email: z.email().max(254),
});

export const applyForRolePromptArgsSchema = z.object({
  role_id: z.string().min(1).max(80).describe("Role id to apply for"),
});

export type ApplicationPayloadInput = {
  role_id: string;
  full_name: string;
  email: string;
  links: string[];
  summary: string;
  cv_markdown: string;
  answers: Array<{ question_id: string; answer: string }>;
  challenge_response?: string;
  consent_accepted: true;
};
