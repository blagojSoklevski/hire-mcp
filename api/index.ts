// Minimal probe: if this still FUNCTION_INVOCATION_FAILED, the crash is
// packaging/runtime config — not hire-mcp app code.
export default async function handler(_request: Request): Promise<Response> {
  return new Response(JSON.stringify({ ok: true, probe: "api-index" }), {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
