"use strict";
(() => {
  const by = id => document.getElementById(id);
  const form = by("loginForm"), gate = by("gate"), app = by("app"), updates = by("updates");
  const scene = gate.querySelector(".scene");
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const watch = (el, attr, fn) => new MutationObserver(fn).observe(el, { attributes: true, attributeFilter: [attr] });
  let submitted = false, rect;
  by("handle").addEventListener("click", () => form.requestSubmit());
  form.addEventListener("submit", () => {
    submitted = true; rect = scene.getBoundingClientRect(); gate.classList.add("opening");
  });
  watch(form, "inert", () => { if (!form.inert && !gate.hidden) gate.classList.remove("opening"); });

  // 空客舱门：先向外顶出，再贴着机身向机头（左侧）平移
  watch(app, "hidden", () => {
    if (app.hidden) { close(); return; }
    if (!submitted) return;
    submitted = false;
    if (calm()) return;
    const layer = document.createElement("div");
    layer.className = "boarding opening"; layer.setAttribute("aria-hidden", "true");
    const copy = scene.cloneNode(true);
    Object.assign(copy.style, { left: rect.left + "px", top: rect.top + "px", width: rect.width + "px", height: rect.height + "px" });
    layer.append(copy); document.body.append(layer);
    gate.classList.remove("opening");
    const door = copy.querySelector("#door"), way = copy.querySelector("#way").getBoundingClientRect();
    door.animate([
      { transform: "none" },
      { transform: "translate(-10px,-6px) scale(1.05)", offset: .3 },
      { transform: "translate(-254px,-6px) scale(1.05)" }
    ], { duration: 1500, delay: 150, fill: "forwards", easing: "ease-in-out" });
    copy.style.transformOrigin = `${way.left + way.width / 2 - rect.left}px ${way.top + way.height / 2 - rect.top}px`;
    copy.animate([{ transform: "none" }, { transform: "scale(8)" }],
      { duration: 800, delay: 1750, fill: "forwards", easing: "ease-in" });
    layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, delay: 2300, fill: "forwards" })
      .onfinish = () => layer.remove();
  });

  // 更新日志：和图库一样在页内切换
  const link = document.querySelector('nav a[href="/updatelog"]');
  const fab = document.querySelector("[data-add]");
  let previous, fabHidden;
  function close() {
    if (updates.hidden) return;
    updates.hidden = true; app.classList.remove("reading"); link.removeAttribute("aria-current");
    if (previous) previous.hidden = false;
    fab.hidden = fabHidden;
  }
  function add(parent, tag, text) {
    const el = document.createElement(tag);
    el.textContent = text; parent.append(el); return el;
  }
  async function load() {
    const list = by("updateList"), headers = { Accept: "application/json" };
    try {
      const token = JSON.parse(sessionStorage.getItem("aircraftSession"))?.token;
      if (token) headers.Authorization = "Bearer " + token;
    } catch {}
    try {
      const r = await fetch("/api/updatelog", { headers, credentials: "same-origin", cache: "no-store" });
      if (r.status === 401) { location.replace("/login?next=updatelog"); return; }
      const data = await r.json();
      const rows = Array.isArray(data) ? data : data.results;
      if (!r.ok || !Array.isArray(rows)) throw new Error();
      list.replaceChildren();
      for (const row of rows) {
        const item = add(list, "article", "");
        add(item, "h2", row.title || "更新记录");
        add(item, "time", row.published || "");
        const ul = add(item, "ul", "");
        for (const line of String(row.details || "").split("\n")) if (line.trim()) add(ul, "li", line);
      }
      if (!rows.length) add(list, "p", "还没有更新记录。");
    } catch {
      list.textContent = "日志没有加载成功，请再点一次“更新日志”。";
    }
  }
  link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (updates.hidden) {
      previous = document.querySelector("main:not([hidden])");
      fabHidden = fab.hidden;
      if (previous) previous.hidden = true;
      fab.hidden = true; updates.hidden = false;
      app.classList.add("reading"); link.setAttribute("aria-current", "page");
    }
    load();
  });
  document.querySelector("header nav").addEventListener("click", e => { if (e.target.closest("button")) close(); }, true);
  addEventListener("popstate", close, true);
})();
