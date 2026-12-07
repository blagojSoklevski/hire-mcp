export interface CompanyConfig {
  name: string;
  tagline: string;
  careersUrl: string;
  mcpPublicUrl: string;
  hiringEmail: string;
  privacyPolicyUrl: string;
  retentionDays: number;
  timezone: string;
  departments: string[];
}

export interface ScreeningQuestion {
  id: string;
  prompt: string;
}

export interface RoleChallenge {
  title: string;
  prompt: string;
}

export interface JobRole {
  id: string;
  title: string;
  department: string;
  location: string;
  employment_type: string;
  remote: boolean;
  status: "open" | "closed";
  summary: string;
  compensation?: string;
  screening_questions: ScreeningQuestion[];
  challenge?: RoleChallenge;
  body: string;
  sourcePath: string;
}

export interface CultureDoc {
  slug: string;
  title: string;
  uri: string;
  body: string;
}

export interface ApplicationAnswer {
  question_id: string;
  answer: string;
}

export interface ApplicationPayload {
  role_id: string;
  full_name: string;
  email: string;
  links: string[];
  summary: string;
  /** Candidate CV / resume as plain Markdown text (no file upload). */
  cv_markdown: string;
  answers: ApplicationAnswer[];
  challenge_response?: string;
  consent_accepted: true;
}

export interface SubmissionReceipt {
  receipt_id: string;
  role_id: string;
  email: string;
  submitted_at: string;
  next_steps: string;
}

export interface SinkResult {
  sink: string;
  ok: boolean;
  detail?: string;
}

export type ApplicationReviewStatus =
  | "new"
  | "reviewing"
  | "interview"
  | "rejected"
  | "hired";

export interface StoredApplication {
  receipt_id: string;
  submitted_at: string;
  company: string;
  role_id: string;
  role_title: string;
  full_name: string;
  email: string;
  links: string[];
  summary: string;
  /** Candidate CV / resume as plain Markdown (empty on legacy rows). */
  cv_markdown: string;
  answers: ApplicationAnswer[];
  challenge_response: string | null;
  consent_accepted: true;
  status: ApplicationReviewStatus;
  status_updated_at: string;
  notes: string;
}
