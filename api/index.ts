export default async function handler(request: Request): Promise<Response> {
  try {
    const { createApp } = await import("../src/app.js");
    return await createApp().fetch(request);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;
    console.error("hire-mcp vercel boot failed:", error);
    return new Response(
      JSON.stringify(
        {
          ok: false,
          error: message,
          stack,
          vercel: Boolean(process.env.VERCEL),
          node: process.version,
        },
        null,
        2,
      ),
      {
        status: 500,
        headers: { "content-type": "application/json; charset=utf-8" },
      },
    );
  }
}
