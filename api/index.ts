export default async function handler(request: Request): Promise<Response> {
  try {
    const { createApp } = await import("../src/app.js");
    const app = createApp();
    return await app.fetch(request);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;
    console.error("hire-mcp vercel handler failed:", error);
    return new Response(
      JSON.stringify({
        ok: false,
        error: message,
        stack,
      }),
      {
        status: 500,
        headers: { "content-type": "application/json; charset=utf-8" },
      },
    );
  }
}
