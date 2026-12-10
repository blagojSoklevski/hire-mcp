import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  appendStoredApplication,
  listStoredApplications,
  updateStoredApplicationNotes,
  updateStoredApplicationStatus,
} from "../../src/store/applications.js";
import { __resetKvForTests, getKvStore } from "../../src/store/kv.js";

describe("applications store", () => {
  let dir: string;
  let previousPath: string | undefined;
  let storePath: string;

  let previousKv: string | undefined;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "hire-mcp-apps-"));
    storePath = path.join(dir, "applications.jsonl");
    previousPath = process.env.APPLICATIONS_LOG_PATH;
    previousKv = process.env.HIRE_MCP_KV;
    process.env.APPLICATIONS_LOG_PATH = storePath;
    process.env.HIRE_MCP_KV = "memory";
  });

  afterEach(() => {
    if (previousPath === undefined) delete process.env.APPLICATIONS_LOG_PATH;
    else process.env.APPLICATIONS_LOG_PATH = previousPath;
    if (previousKv === undefined) delete process.env.HIRE_MCP_KV;
    else process.env.HIRE_MCP_KV = previousKv;
    rmSync(dir, { recursive: true, force: true });
  });

  it("appends, normalizes legacy rows, and updates status/notes", async () => {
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

    await appendStoredApplication({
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

    const listed = await listStoredApplications();
    expect(listed.map((a) => a.receipt_id)).toEqual(["app_new", "app_old"]);
    expect(listed[1]).toMatchObject({
      receipt_id: "app_old",
      status: "new",
      notes: "",
      cv_markdown: "",
      status_updated_at: "2026-01-01T10:00:00.000Z",
    });

    expect(await updateStoredApplicationStatus("app_old", "interview")).toEqual({ ok: true });
    expect(await updateStoredApplicationStatus("missing", "hired")).toEqual({
      ok: false,
      error: "Unknown receipt_id: missing",
    });
    expect(await updateStoredApplicationStatus("app_old", "nope" as "hired")).toEqual({
      ok: false,
      error: "Invalid status: nope",
    });

    expect(await updateStoredApplicationNotes("app_new", "schedule screen")).toEqual({ ok: true });
    expect(await updateStoredApplicationNotes("missing", "x")).toEqual({
      ok: false,
      error: "Unknown receipt_id: missing",
    });

    const after = await listStoredApplications();
    expect(after.find((a) => a.receipt_id === "app_old")?.status).toBe("interview");
    expect(after.find((a) => a.receipt_id === "app_new")?.notes).toBe("schedule screen");
  });

  it("skips corrupt JSONL lines instead of failing the list", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    writeFileSync(
      storePath,
      `${JSON.stringify({
        receipt_id: "app_ok",
        submitted_at: "2026-01-01T10:00:00.000Z",
        company: "Northbeam",
        role_id: "senior-fullstack",
        role_title: "Senior Fullstack Engineer",
        full_name: "Ok",
        email: "ok@example.com",
        links: [],
        summary: "ok",
        answers: [],
        challenge_response: null,
        consent_accepted: true,
      })}\n{"receipt_id": "broken"\n`,
      "utf8",
    );
    const listed = await listStoredApplications();
    expect(listed.map((a) => a.receipt_id)).toEqual(["app_ok"]);
  });

  it("keeps concurrent per-key index appends without dropping ids", async () => {
    await __resetKvForTests();
    const kv = getKvStore();
    await Promise.all(
      Array.from({ length: 20 }, async (_, i) => {
        const id = `app_c_${i}`;
        await kv.setJson(`hire:app:${id}`, { receipt_id: id });
        await kv.listPush("hire:app-index", id);
      }),
    );
    const ids = await kv.listRange("hire:app-index");
    expect(ids).toHaveLength(20);
    expect(new Set(ids).size).toBe(20);
  });
});
