import { sessionToken } from "../../lib/gallery-session.js";

export async function onRequest({ request, env }) {
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin"
  };
  const send = (value, status = 200) => Response.json(value, { status, headers });
  if (request.method !== "GET") return send({ error: "仅支持 GET" }, 405);
  const token = sessionToken(request);
  if (!token) return send({ error: "请登录" }, 401);
  try {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const key = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
    const session = await env.DB.prepare(
      "SELECT username FROM sessions WHERE token = ? AND expires > unixepoch()"
    ).bind(key).first();
    if (!session) return send({ error: "请重新登录" }, 401);
    const { results } = await env.DB.prepare(
      "SELECT published, title, details FROM gallery_updates ORDER BY published DESC, rowid DESC"
    ).all();
    return send(results);
  } catch {
    return send({ error: "无法读取更新日志，请检查 D1 连接和日志表。" }, 503);
  }
}
