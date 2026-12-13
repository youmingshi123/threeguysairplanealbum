import { sessionToken } from "../../lib/gallery-session.js";

async function readUpdates(db) {
  const query = () => db.prepare(
    "SELECT published, title, details FROM gallery_updates ORDER BY published DESC"
  ).all();
  try {
    return await query();
  } catch (error) {
    // 只在确实缺表时初始化。已有表、日志及其他图库数据均不改动。
    const reason = [error?.message, error?.cause?.message].join(" ");
    if (!/no such table:\s*(?:main\.)?gallery_updates\b/i.test(reason)) throw error;
    await db.prepare(`CREATE TABLE IF NOT EXISTS gallery_updates (
      id TEXT PRIMARY KEY NOT NULL, published TEXT NOT NULL,
      title TEXT NOT NULL, details TEXT NOT NULL
    )`).run();
    return await query();
  }
}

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
  if (!env.DB?.prepare) return send({ code: "DB_BINDING", error: "未配置 D1 绑定 DB。" }, 503);
  try {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const key = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
    const session = await env.DB.prepare(
      "SELECT username FROM sessions WHERE token = ? AND expires > unixepoch()"
    ).bind(key).first();
    if (!session) return send({ error: "请重新登录" }, 401);
  } catch {
    return send({ code: "SESSION_DB", error: "无法验证登录状态，请检查 DB 绑定和 sessions 表。" }, 503);
  }
  try {
    const { results } = await readUpdates(env.DB);
    return send(results);
  } catch (error) {
    if (/no such column/i.test([error?.message, error?.cause?.message].join(" "))) {
      return send({code: "LOG_COLUMNS", error: "请检查 gallery_updates 表的 published、title 和 details 列。"}, 503);
    }
    return send({code: "LOG_DB", error: "无法读取 D1 日志表 gallery_updates。"}, 503);
  }
}
