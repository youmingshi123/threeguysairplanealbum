"use strict";
const logList = document.getElementById("releases");
const logPage = document.querySelector("section");
const logHeader = document.querySelector("header");
const message = document.getElementById("status");
const back = document.getElementById("back");
const retry = document.getElementById("retry");
let current;
retry.addEventListener("click", loadLog);

function clearLog() {
  current?.abort();
  logList.replaceChildren();
  logPage.hidden = logHeader.hidden = back.hidden = retry.hidden = true;
  document.title = "三溅客的飞机图库";
  message.textContent = "正在检查登录状态…";
  message.hidden = false;
}
function item(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function release(entry) {
  const row = document.createElement("article");
  row.className = "release";
  const published = String(entry.published ?? "");
  const date = item("time", published.replace(/^(\d{4})-(\d\d)-(\d\d)$/, "$1 年 $2 月 $3 日"));
  date.dateTime = published;
  const body = document.createElement("div");
  const list = document.createElement("ul");
  for (const line of String(entry.details ?? "").split("\n")) {
    if (line.trim()) list.append(item("li", line));
  }
  body.append(item("h2", entry.title || "更新记录"), list);
  row.append(date, body);
  return row;
}
class LogError extends Error {}
const routeError = "日志接口未正确部署，请检查仓库里的 functions/api/updatelog.js。";
async function getEntries(response) {
  const type = response.headers.get("content-type") || "";
  if (response.status === 404 || type.includes("text/html")) {
    throw new LogError(routeError + "（HTTP " + response.status + "）");
  }
  let result;
  try { result = await response.json(); }
  catch { throw new LogError("日志接口返回格式异常（HTTP " + response.status + "）。请检查 Pages 部署。"); }
  if (!response.ok) {
    const reason = typeof result?.error === "string" ? result.error : "日志接口请求失败。";
    throw new LogError(reason + "（HTTP " + response.status + "）");
  }
  const rows = Array.isArray(result) ? result : result?.results;
  if (!Array.isArray(rows)) throw new LogError("日志数据格式不匹配，请同步更新日志页面和接口。");
  return rows.filter(row => row && typeof row === "object");
}
async function loadLog() {
  clearLog();
  current = new AbortController();
  const { signal } = current;
  const headers = { Accept: "application/json" };
  try {
    const token = JSON.parse(sessionStorage.getItem("aircraftSession"))?.token;
    if (/^[0-9a-f]{64}$/.test(token)) headers.Authorization = "Bearer " + token;
  } catch {}
  try {
    const r = await fetch("/api/updatelog", {
      headers, credentials: "same-origin", cache: "no-store", signal
    });
    if (signal.aborted) return;
    if (r.status === 401) {
      try { sessionStorage.removeItem("aircraftSession"); } catch {}
      location.replace("/login?next=updatelog");
      return;
    }
    const entries = await getEntries(r);
    if (signal.aborted) return;
    if (entries.length) logList.replaceChildren(...entries.map(release));
    else logList.append(item("p", "暂无更新记录。如需导入历史日志，请在图库所绑定的 D1 数据库执行日志初始化 SQL。"));
    message.hidden = true;
    document.title = "更新日志 · 三溅客的飞机图库";
    logPage.hidden = logHeader.hidden = false;
  } catch (error) {
    if (signal.aborted) return;
    message.textContent = error instanceof LogError ? error.message : "连接日志接口失败，请检查网络后重新加载。";
    retry.hidden = back.hidden = false;
  }
}
window.addEventListener("pagehide", clearLog);
window.addEventListener("pageshow", () => { if (!document.hidden) loadLog(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) clearLog();
  else loadLog();
});
