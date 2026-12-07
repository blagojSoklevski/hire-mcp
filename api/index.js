export const config = { runtime: "edge" };

export default function handler() {
  return new Response(JSON.stringify({ ok: true, probe: "edge" }), {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
