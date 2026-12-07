import "./setup-root.js";
import { createApp } from "../src/app.js";

const app = createApp();

export default function handler(request: Request): Response | Promise<Response> {
  return app.fetch(request);
}
