export default async function handler() {
  return new Response(JSON.stringify({ ok: true, probe: "api-index-js" }), {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
