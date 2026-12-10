import { randomUUID } from "node:crypto";
import { tryClaimSubmission } from "../middleware/duplicates.js";
import { loadCompanyConfig } from "../loaders/company.js";
import { getRoleById } from "../loaders/jobs.js";
import type { ApplicationPayloadInput } from "../schemas.js";
import { deliverApplication } from "../sinks/index.js";
import {
  appendStoredApplication,
  getStoredApplication,
} from "../store/applications.js";
import { findReceipt, saveReceipt } from "../store/receipts.js";
import { clearSession } from "../store/sessions.js";
import type { StoredApplication, SubmissionReceipt } from "../types.js";
import { buildPayloadFromSession } from "./sessions.js";

export interface ValidationIssue {
  field: string;
  message: string;
}

export async function resolveApplicationPayload(
  sessionId: string,
  partial?: Partial<ApplicationPayloadInput>,
): Promise<
  { ok: true; payload: ApplicationPayloadInput } | { ok: false; issues: ValidationIssue[] }
> {
  const fromSession = await buildPayloadFromSession(sessionId);
  if (!fromSession.ok) {
    return {
      ok: false,
      issues: [{ field: "session_id", message: fromSession.error }],
    };
  }

  const payload: ApplicationPayloadInput = {
    ...fromSession.payload,
    cv_markdown: partial?.cv_markdown?.trim() || fromSession.payload.cv_markdown,
    challenge_response:
      partial?.challenge_response?.trim() || fromSession.payload.challenge_response,
    answers: partial?.answers?.length ? partial.answers : fromSession.payload.answers,
  };

  return { ok: true, payload };
}

export function validateApplicationDraft(input: ApplicationPayloadInput): {
  ok: boolean;
  issues: ValidationIssue[];
  warnings: ValidationIssue[];
} {
  const issues: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const company = loadCompanyConfig();
  const role = getRoleById(input.role_id);

  if (!role || role.status !== "open") {
    issues.push({ field: "role_id", message: `No open role found for id "${input.role_id}".` });
  }

  if (!input.consent_accepted) {
    issues.push({
      field: "consent_accepted",
      message: `Must be true after accepting the privacy policy (${company.privacyPolicyUrl}).`,
    });
  }

  if (!input.cv_markdown?.trim() || input.cv_markdown.trim().length < 40) {
    issues.push({
      field: "cv_markdown",
      message: "CV is required as plain Markdown text (call get_next_question / provide_cv).",
    });
  }

  if (role) {
    const requiredIds = new Set(role.screening_questions.map((q) => q.id));
    const answered = new Set(input.answers.map((a) => a.question_id));
    for (const id of requiredIds) {
      if (!answered.has(id)) {
        issues.push({
          field: "answers",
          message: `Missing answer for screening question "${id}". Continue with get_next_question.`,
        });
      }
    }
    if (role.challenge && !input.challenge_response?.trim()) {
      issues.push({
        field: "challenge_response",
        message: "This role requires a challenge response. Call get_next_question / answer_challenge.",
      });
    }
  }

  if (input.summary.length > 1800) {
    warnings.push({
      field: "summary",
      message: "Summary is close to the 2000 character limit.",
    });
  }

  return { ok: issues.length === 0, issues, warnings };
}

export async function submitApplication(
  sessionId: string,
  partial?: Partial<ApplicationPayloadInput>,
): Promise<
  | { ok: true; receipt: SubmissionReceipt; sinks: Awaited<ReturnType<typeof deliverApplication>> }
  | { ok: false; issues: ValidationIssue[]; duplicate?: { receipt_id: string } }
> {
  const resolved = await resolveApplicationPayload(sessionId, partial);
  if (!resolved.ok) {
    return { ok: false, issues: resolved.issues };
  }

  const preview = validateApplicationDraft(resolved.payload);
  if (!preview.ok) {
    return { ok: false, issues: preview.issues };
  }

  const normalized = resolved.payload;
  const role = getRoleById(normalized.role_id)!;
  const company = loadCompanyConfig();
  const cooldownMs = Number(process.env.DUPLICATE_COOLDOWN_MS ?? 24 * 60 * 60 * 1000);

  const receiptId = `app_${randomUUID()}`;
  const claimed = await tryClaimSubmission(
    normalized.email,
    normalized.role_id,
    receiptId,
    cooldownMs,
  );
  if (!claimed.ok) {
    return {
      ok: false,
      issues: [
        {
          field: "email",
          message: "A recent application for this role already exists. Try again later or contact the hiring team.",
        },
      ],
      // Internal only — not exposed in MCP tool result text by server.ts when generic.
      duplicate: { receipt_id: claimed.existingReceiptId },
    };
  }

  const submittedAt = new Date().toISOString();
  const storeRecord: StoredApplication = {
    receipt_id: receiptId,
    submitted_at: submittedAt,
    company: company.name,
    role_id: role.id,
    role_title: role.title,
    full_name: normalized.full_name,
    email: normalized.email,
    links: normalized.links,
    summary: normalized.summary,
    cv_markdown: normalized.cv_markdown,
    answers: normalized.answers,
    challenge_response: normalized.challenge_response ?? null,
    consent_accepted: true,
    consented_at: submittedAt,
    privacy_policy_url: company.privacyPolicyUrl,
    retention_days: company.retentionDays,
    status: "new",
    status_updated_at: submittedAt,
    notes: "",
  };

  try {
    await appendStoredApplication(storeRecord);
  } catch (err) {
    // Release cooldown claim so the candidate can retry.
    const { releaseSubmissionClaim } = await import("../middleware/duplicates.js");
    await releaseSubmissionClaim(normalized.email, normalized.role_id);
    return {
      ok: false,
      issues: [
        {
          field: "store",
          message: `Could not save your application (${err instanceof Error ? err.message : String(err)}). Please try submit_application again.`,
        },
      ],
    };
  }

  const receipt: SubmissionReceipt = {
    receipt_id: receiptId,
    role_id: role.id,
    email: normalized.email,
    submitted_at: submittedAt,
    next_steps: `We received your application for ${role.title}. The team reviews submissions at ${company.hiringEmail}. Typical response time is covered in company://hiring-process. Data retention: ${company.retentionDays} days per ${company.privacyPolicyUrl}.`,
  };

  await saveReceipt(receipt);
  await clearSession(sessionId);

  const sinks = await deliverApplication({
    company,
    role,
    application: normalized,
    receipt,
  });

  return { ok: true, receipt, sinks };
}

export async function checkStatus(receiptId: string, email: string) {
  const receipt = await findReceipt(receiptId, email);
  if (!receipt) {
    return {
      found: false as const,
      message: "No matching receipt for that id + email pair.",
    };
  }

  const stored = await getStoredApplication(receiptId);
  return {
    found: true as const,
    receipt_id: receipt.receipt_id,
    role_id: receipt.role_id,
    submitted_at: receipt.submitted_at,
    status: stored?.status ?? "received",
  };
}
