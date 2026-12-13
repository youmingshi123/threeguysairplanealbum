"use strict";
const logList = document.getElementById("releases");
const logPage = document.querySelector("section");
const logHeader = document.querySelector("header");
const message = document.getElementById("status");
const back = document.getElementById("back");
let current;

function clearLog() {
  current?.abort();
  logList.replaceChildren();
  logPage.hidden = logHeader.hidden = back.hidden = true;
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
  const date = item("time", entry.published.replace(/^(\d{4})-(\d\d)-(\d\d)$/, "$1 年 $2 月 $3 日"));
  date.dateTime = entry.published;
  const body = document.createElement("div");
  const list = document.createElement("ul");
  for (const line of entry.details.split("\n")) {
    if (line.trim()) list.append(item("li", line));
  }
  body.append(item("h2", entry.title), list);
  row.append(date, body);
  return row;
}
async function loadLog() {
  clearLog();
  current = new AbortController();
  const { signal } = current;
  const headers = {};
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
    const entries = await r.json();
    if (signal.aborted) return;
    if (!r.ok || !Array.isArray(entries)) throw new Error();
    if (entries.length) logList.replaceChildren(...entries.map(release));
    else logList.append(item("p", "暂无更新记录"));
    message.hidden = true;
    document.title = "更新日志 · 三溅客的飞机图库";
    logPage.hidden = logHeader.hidden = false;
  } catch {
    if (signal.aborted) return;
    message.textContent = "暂时无法加载，请刷新重试。";
    back.hidden = false;
  }
}
window.addEventListener("pagehide", clearLog);
window.addEventListener("pageshow", () => { if (!document.hidden) loadLog(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) clearLog();
  else loadLog();
});
