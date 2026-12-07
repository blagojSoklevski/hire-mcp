import { createApp } from "../src/app.js";

// Vercel Node invokes a Web Fetch handler (Request => Response).
// Export the Hono app directly — do not use @hono/node-server/vercel
// (that adapter expects Node IncomingMessage/ServerResponse).
const app = createApp();

export default app;
