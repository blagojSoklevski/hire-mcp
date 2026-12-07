import { createApp } from "../src/app.js";

// Vercel Node Web handlers must be a function (Request => Response).
// Exporting the Hono app object itself is not callable and crashes cold start.
const app = createApp();

export default function handler(request: Request): Promise<Response> | Response {
  return app.fetch(request);
}
