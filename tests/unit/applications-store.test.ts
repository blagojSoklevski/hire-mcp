import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  appendStoredApplication,
  listStoredApplications,
  updateStoredApplicationNotes,
  updateStoredApplicationStatus,
} from "../../src/store/applications.js";

describe("applications store", () => {
  let dir: string;
  let previousPath: string | undefined;
  let storePath: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "hire-mcp-apps-"));
    storePath = path.join(dir, "applications.jsonl");
    previousPath = process.env.APPLICATIONS_LOG_PATH;
    process.env.APPLICATIONS_LOG_PATH = storePath;
  });

  afterEach(() => {
    if (previousPath === undefined) delete process.env.APPLICATIONS_LOG_PATH;
    else process.env.APPLICATIONS_LOG_PATH = previousPath;
    rmSync(dir, { recursive: true, force: true });
  });

  it("appends, normalizes legacy rows, and updates status/notes", () => {
    writeFileSync(
      storePath,
      `${JSON.stringify({
        receipt_id: "app_old",
        submitted_at: "2026-01-01T10:00:00.000Z",
        company: "Northbeam",
        role_id: "senior-fullstack",
        role_title: "Senior Fullstack Engineer",
        full_name: "Legacy Candidate",
        email: "legacy@example.com",
        links: [],
        summary: "Legacy row without status fields",
        answers: [],
        challenge_response: null,
        consent_accepted: true,
      })}\n`,
      "utf8",
    );

    appendStoredApplication({
      receipt_id: "app_new",
      submitted_at: "2026-01-02T10:00:00.000Z",
      company: "Northbeam",
      role_id: "product-designer",
      role_title: "Product Designer",
      full_name: "New Candidate",
      email: "new@example.com",
      links: ["https://example.com"],
      summary: "Fresh application",
      cv_markdown: "# CV\n\nExperience bullets go here for length.",
      answers: [{ question_id: "q1", answer: "yes" }],
      challenge_response: "done",
      consent_accepted: true,
      status: "reviewing",
      status_updated_at: "2026-01-02T11:00:00.000Z",
      notes: "promising",
    });

    const listed = listStoredApplications();
    expect(listed.map((a) => a.receipt_id)).toEqual(["app_new", "app_old"]);
    expect(listed[1]).toMatchObject({
      receipt_id: "app_old",
      status: "new",
      notes: "",
      cv_markdown: "",
      status_updated_at: "2026-01-01T10:00:00.000Z",
    });

    expect(updateStoredApplicationStatus("app_old", "interview")).toEqual({ ok: true });
    expect(updateStoredApplicationStatus("missing", "hired")).toEqual({
      ok: false,
      error: "Unknown receipt_id: missing",
    });
    expect(updateStoredApplicationStatus("app_old", "nope" as "hired")).toEqual({
      ok: false,
      error: "Invalid status: nope",
    });

    expect(updateStoredApplicationNotes("app_new", "schedule screen")).toEqual({ ok: true });
    expect(updateStoredApplicationNotes("missing", "x")).toEqual({
      ok: false,
      error: "Unknown receipt_id: missing",
    });

    const after = listStoredApplications();
    expect(after.find((a) => a.receipt_id === "app_old")?.status).toBe("interview");
    expect(after.find((a) => a.receipt_id === "app_new")?.notes).toBe("schedule screen");
  });
});
