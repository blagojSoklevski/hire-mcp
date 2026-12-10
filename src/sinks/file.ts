import { applicationsStoreLabel } from "../store/applications.js";
import type { ApplicationSink } from "./types.js";

/**
 * Confirms durable storage already performed by submitApplication.
 * Kept as a sink so tool results still report where applications live.
 */
export const fileSink: ApplicationSink = {
  name: "file",
  enabled: () => process.env.APPLICATIONS_LOG !== "0",
  async deliver() {
    const location = applicationsStoreLabel();
    console.error(`[hire-mcp] Application stored at ${location}`);
    return { sink: "file", ok: true, detail: location };
  },
};
