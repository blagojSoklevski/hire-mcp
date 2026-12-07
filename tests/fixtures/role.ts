import type { JobRole } from "../../src/types.js";

export function makeRole(overrides: Partial<JobRole> = {}): JobRole {
  return {
    id: "senior-fullstack",
    title: "Senior Fullstack Engineer",
    department: "Engineering",
    location: "Remote (EU-friendly)",
    employment_type: "full-time",
    remote: true,
    status: "open",
    summary: "Build hiring MCP tooling.",
    screening_questions: [
      { id: "q_stack", prompt: "Describe a TypeScript service you owned end-to-end." },
      { id: "q_agents", prompt: "How have you used AI assistants in your workflow?" },
    ],
    challenge: {
      title: "Tiny intake sketch",
      prompt: "Sketch a 3-step MCP apply flow for a designer role.",
    },
    body: "## Role\n\nOwn the careers MCP.",
    sourcePath: "/tmp/senior-fullstack.md",
    ...overrides,
  };
}

export const SAMPLE_CV = [
  "# Jane Doe",
  "",
  "## Experience",
  "",
  "- Built TypeScript HTTP services",
  "- Shipped developer tools used by small teams",
].join("\n");

export const SAMPLE_PROFILE = {
  full_name: "Jane Doe",
  email: "jane@example.com",
  links: ["https://github.com/jane"],
  summary: "Staff engineer focused on developer tools and MCP intake flows.",
  consent_accepted: true as const,
};
