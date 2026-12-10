import { describe, expect, it } from "vitest";
import {
  answerQuestionInputSchema,
  checkApplicationStatusInputSchema,
  provideApplicantInfoInputSchema,
  provideCvInputSchema,
  sessionIdSchema,
} from "../../src/schemas.js";

describe("schemas", () => {
  it("accepts a valid session id and rejects oversized ids", () => {
    expect(sessionIdSchema.parse("sess_abc")).toBe("sess_abc");
    expect(() => sessionIdSchema.parse("")).toThrow();
    expect(() => sessionIdSchema.parse("x".repeat(81))).toThrow();
  });

  it("requires consent_accepted literal true and valid email/links", () => {
    const valid = {
      session_id: "sess_1",
      full_name: "Jane Doe",
      email: "jane@example.com",
      links: ["https://github.com/jane"],
      summary: "Builder of MCP services",
      consent_accepted: true as const,
    };
    expect(provideApplicantInfoInputSchema.parse(valid).links).toEqual(valid.links);

    expect(() =>
      provideApplicantInfoInputSchema.parse({ ...valid, consent_accepted: false }),
    ).toThrow();
    expect(() =>
      provideApplicantInfoInputSchema.parse({ ...valid, email: "not-an-email" }),
    ).toThrow();
    expect(() =>
      provideApplicantInfoInputSchema.parse({
        ...valid,
        links: [
          "https://a.com",
          "https://b.com",
          "https://c.com",
          "https://d.com",
          "https://e.com",
          "https://f.com",
        ],
      }),
    ).toThrow();
    expect(() =>
      provideApplicantInfoInputSchema.parse({
        ...valid,
        links: ["javascript:alert(1)"],
      }),
    ).toThrow();
  });

  it("enforces CV length bounds", () => {
    expect(() =>
      provideCvInputSchema.parse({ session_id: "sess_1", cv_markdown: "too short" }),
    ).toThrow();
    expect(
      provideCvInputSchema.parse({
        session_id: "sess_1",
        cv_markdown: "x".repeat(40),
      }).cv_markdown,
    ).toHaveLength(40);
    expect(() =>
      provideCvInputSchema.parse({
        session_id: "sess_1",
        cv_markdown: "x".repeat(30_001),
      }),
    ).toThrow();
  });

  it("bounds answer and status lookup inputs", () => {
    expect(
      answerQuestionInputSchema.parse({
        session_id: "sess_1",
        question_id: "q_stack",
        answer: "Built hiring intake services.",
      }).question_id,
    ).toBe("q_stack");
    expect(() =>
      answerQuestionInputSchema.parse({
        session_id: "sess_1",
        question_id: "q_stack",
        answer: "x".repeat(2001),
      }),
    ).toThrow();

    expect(
      checkApplicationStatusInputSchema.parse({
        receipt_id: "app_1",
        email: "jane@example.com",
      }).receipt_id,
    ).toBe("app_1");
    expect(() =>
      checkApplicationStatusInputSchema.parse({
        receipt_id: "app_1",
        email: "bad",
      }),
    ).toThrow();
  });
});
