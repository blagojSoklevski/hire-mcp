import { McpServer } from "@modelcontextprotocol/server";
import { loadCompanyConfig } from "./loaders/company.js";
import { loadCultureDocs } from "./loaders/culture.js";
import { getOpenRoles, getRoleById } from "./loaders/jobs.js";
import {
  abandonApplicationInputSchema,
  answerChallengeInputSchema,
  answerQuestionInputSchema,
  applyForRolePromptArgsSchema,
  checkApplicationStatusInputSchema,
  getNextQuestionInputSchema,
  getRoleDetailsInputSchema,
  listOpenRolesInputSchema,
  previewApplicationInputSchema,
  provideApplicantInfoInputSchema,
  provideCvInputSchema,
  startApplicationInputSchema,
  submitApplicationInputSchema,
} from "./schemas.js";
import {
  checkStatus,
  resolveApplicationPayload,
  submitApplication,
  validateApplicationDraft,
} from "./services/applications.js";
import {
  answerChallenge,
  answerQuestion,
  beginApplication,
  cancelApplication,
  getNextQuestion,
  saveApplicantInfo,
  saveCv,
} from "./services/sessions.js";

function textResult(data: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    isError,
  };
}

export function createHireMcpServer(): McpServer {
  const company = loadCompanyConfig();
  const server = new McpServer(
    {
      name: `${company.name} Hiring MCP`,
      version: "0.1.0",
    },
    {
      instructions: [
        `You are helping a candidate apply to ${company.name} through this hiring MCP.`,
        "CRITICAL: start_application returns a session_id. Pass that same session_id on EVERY follow-up tool call.",
        "STRICT apply order (never skip):",
        "1) start_application(role_id) → save session_id",
        "2) Ask ONLY basics (name, email, summary, links, privacy consent). Never mention CV or screening yet.",
        "3) provide_applicant_info({ session_id, ...basics, consent_accepted: true })",
        "4) get_next_question → ask for CV as plain Markdown → provide_cv({ session_id, cv_markdown })",
        "5) get_next_question → ask ONLY that one screening question → answer_question",
        "6) Repeat step 5 until challenge/ready_to_submit",
        "7) preview_application({ session_id }) then submit_application({ session_id })",
        "Never invent screening questions. Never list multiple screening questions in one message.",
        "Never read local job/question files for interview questions — only use get_next_question.",
        "Each candidate/conversation has its own session_id; do not reuse another candidate's session_id.",
      ].join("\n"),
    },
  );

  server.registerTool(
    "list_open_roles",
    {
      title: "List open roles",
      description:
        "List currently open roles. Optional filters: department, location substring, remote_only.",
      inputSchema: listOpenRolesInputSchema,
    },
    async (args) => {
      const roles = getOpenRoles(args).map((role) => ({
        id: role.id,
        title: role.title,
        department: role.department,
        location: role.location,
        employment_type: role.employment_type,
        remote: role.remote,
        summary: role.summary,
      }));
      return textResult({ company: company.name, count: roles.length, roles });
    },
  );

  server.registerTool(
    "get_role_details",
    {
      title: "Get role details",
      description:
        "Return the public role description. Screening questions are NOT included.",
      inputSchema: getRoleDetailsInputSchema,
    },
    async ({ role_id }) => {
      const role = getRoleById(role_id);
      if (!role || role.status !== "open") {
        return textResult({ error: `No open role found for id "${role_id}".` }, true);
      }
      return textResult({
        id: role.id,
        title: role.title,
        department: role.department,
        location: role.location,
        employment_type: role.employment_type,
        remote: role.remote,
        summary: role.summary,
        compensation: role.compensation ?? null,
        description_markdown: role.body,
        screening_questions_locked: true,
        how_to_apply:
          "start_application → keep session_id → provide_applicant_info → provide_cv (Markdown CV) → get_next_question (one at a time) → answer_question → submit_application",
        privacy_policy_url: company.privacyPolicyUrl,
        retention_days: company.retentionDays,
        hiring_email: company.hiringEmail,
      });
    },
  );

  server.registerTool(
    "start_application",
    {
      title: "Start application",
      description:
        "Begin applying to one role. Returns a session_id you MUST pass to all follow-up tools. Basics checklist only — no screening questions.",
      inputSchema: startApplicationInputSchema,
    },
    async ({ role_id }) => {
      const result = await beginApplication(role_id);
      return textResult(result, !result.ok);
    },
  );

  server.registerTool(
    "provide_applicant_info",
    {
      title: "Provide applicant info",
      description:
        "Save basics for a session_id (name, email, summary, links, privacy consent). Next step is the Markdown CV via get_next_question / provide_cv.",
      inputSchema: provideApplicantInfoInputSchema,
    },
    async ({ session_id, ...profile }) => {
      const result = await saveApplicantInfo(session_id, profile);
      return textResult(result, !result.ok);
    },
  );

  server.registerTool(
    "provide_cv",
    {
      title: "Provide CV (Markdown)",
      description:
        "Save the candidate CV/resume as plain Markdown text for session_id. Required after basics and before screening questions.",
      inputSchema: provideCvInputSchema,
    },
    async ({ session_id, cv_markdown }) => {
      const result = await saveCv(session_id, cv_markdown);
      return textResult(result, !result.ok);
    },
  );

  server.registerTool(
    "get_next_question",
    {
      title: "Get next question",
      description:
        "Return exactly ONE next step for session_id: CV request, a single screening question, the challenge, or ready_to_submit.",
      inputSchema: getNextQuestionInputSchema,
    },
    async ({ session_id }) => {
      const result = await getNextQuestion(session_id);
      return textResult(result, !result.ok);
    },
  );

  server.registerTool(
    "answer_question",
    {
      title: "Answer question",
      description: "Save one screening answer for session_id.",
      inputSchema: answerQuestionInputSchema,
    },
    async ({ session_id, question_id, answer }) => {
      const result = await answerQuestion(session_id, question_id, answer);
      return textResult(result, !result.ok);
    },
  );

  server.registerTool(
    "answer_challenge",
    {
      title: "Answer challenge",
      description: "Save the mini-challenge response for session_id after screening questions are done.",
      inputSchema: answerChallengeInputSchema,
    },
    async ({ session_id, challenge_response }) => {
      const result = await answerChallenge(session_id, challenge_response);
      return textResult(result, !result.ok);
    },
  );

  server.registerTool(
    "abandon_application",
    {
      title: "Abandon application",
      description: "Cancel one in-progress application session by session_id.",
      inputSchema: abandonApplicationInputSchema,
    },
    async ({ session_id }) => textResult(await cancelApplication(session_id)),
  );

  server.registerTool(
    "preview_application",
    {
      title: "Preview application",
      description: "Validate the draft for session_id. Payload is taken from the session.",
      inputSchema: previewApplicationInputSchema,
    },
    async ({ session_id, ...rest }) => {
      const resolved = await resolveApplicationPayload(session_id, rest);
      if (!resolved.ok) return textResult({ ok: false, issues: resolved.issues }, true);
      const result = validateApplicationDraft(resolved.payload);
      return textResult({ ...result, session_id, draft: resolved.payload }, !result.ok);
    },
  );

  server.registerTool(
    "submit_application",
    {
      title: "Submit application",
      description: "Submit the completed application for session_id.",
      inputSchema: submitApplicationInputSchema,
    },
    async ({ session_id, ...rest }) => {
      const result = await submitApplication(session_id, rest);
      if (!result.ok) {
        return textResult(
          {
            ok: false,
            issues: result.issues,
            // Do not leak internal receipt ids on duplicate collisions.
            duplicate: result.duplicate ? true : null,
          },
          true,
        );
      }
      return textResult({
        ok: true,
        receipt_id: result.receipt.receipt_id,
        submitted_at: result.receipt.submitted_at,
        next_steps: result.receipt.next_steps,
        sinks: result.sinks,
      });
    },
  );

  server.registerTool(
    "check_application_status",
    {
      title: "Check application status",
      description:
        "Confirm that a submission was received using receipt_id + email. Returns no sensitive PII.",
      inputSchema: checkApplicationStatusInputSchema,
    },
    async ({ receipt_id, email }) => textResult(await checkStatus(receipt_id, email)),
  );

  for (const doc of loadCultureDocs()) {
    server.registerResource(
      doc.slug,
      doc.uri,
      {
        title: doc.title,
        description: `${company.name} — ${doc.title}`,
        mimeType: "text/markdown",
      },
      async (uri) => ({
        contents: [{ uri: uri.href, mimeType: "text/markdown", text: doc.body }],
      }),
    );
  }

  server.registerPrompt(
    "apply-for-role",
    {
      title: "Apply for a role",
      description:
        "Guided workflow for helping a candidate apply through this hiring MCP.",
      argsSchema: applyForRolePromptArgsSchema,
    },
    ({ role_id }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: [
              `Help me apply to ${company.name} for role_id "${role_id}" via their hiring MCP.`,
              "",
              "Hard rules:",
              "- Keep the session_id from start_application and pass it on every tool call.",
              "- Phase 1: ask ONLY basics (name, email, summary, links, privacy consent).",
              "- Phase 2: get_next_question → ask for CV as plain Markdown → provide_cv({session_id, cv_markdown}).",
              "- NEVER show screening questions or the challenge during basics/CV.",
              "- Phase 3: call get_next_question({session_id}) and ask ONLY that one returned question.",
              "- After each answer, call answer_question({session_id, ...}), then get_next_question again.",
              "- Do not dump multiple questions in one message.",
              "",
              "Workflow:",
              "1. get_role_details",
              "2. start_application → remember session_id",
              "3. Ask basics only → provide_applicant_info({session_id, ..., consent_accepted:true})",
              "4. get_next_question → collect Markdown CV → provide_cv({session_id, cv_markdown})",
              "5. Loop: get_next_question({session_id}) → ask that one question → answer_question({session_id, ...})",
              "6. If challenge step appears → ask only that → answer_challenge({session_id, ...})",
              "7. When phase is ready_to_submit → preview_application({session_id}) → submit_application({session_id})",
              "8. Show receipt_id",
            ].join("\n"),
          },
        },
      ],
    }),
  );

  return server;
}
