"use strict";
(() => {
  const by = id => document.getElementById(id);
  const form = by("loginForm"), gate = by("gate"), app = by("app"), updates = by("updates");
  const scene = gate.querySelector(".scene");
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const watch = (el, attr, fn) => new MutationObserver(fn).observe(el, { attributes: true, attributeFilter: [attr] });
  let submitted = false, rect, quiet = 0;
  const fade = el => { if (!calm()) el?.animate([{ opacity: 0 }, { opacity: 1 }], 350); };
  by("handle").addEventListener("click", () => form.requestSubmit());
  form.addEventListener("submit", () => {
    submitted = true; rect = scene.getBoundingClientRect(); gate.classList.add("opening");
  });
  watch(form, "inert", () => { if (!form.inert && !gate.hidden) gate.classList.remove("opening"); });

  // 空客舱门：登录时开门；换页时先关门再开门
  const shut = "none", pop = "translate(-8px,-4px) scale(1.04)", open = "translate(-218px,-4px) scale(1.04)";
  // 页面与舱门：首页 1L、团队 2L、我的 3L、统计 4L
  const doors = { home: ["", 595, 178, 195, 402], team: ["-2l", 541, 179, 196, 411],
    mine: ["-3l", 541, 179, 196, 411], stats: ["-4l", 539, 275, 198, 307] };
  const url = (suffix, part) => `/a350${suffix}-${part}.webp?v=4`;
  for (const [suffix] of Object.values(doors)) for (const part of ["body", "door"]) new Image().src = url(suffix, part);
  function paint(copy, id) {
    const [suffix, x, y, width, height] = doors[id];
    copy.querySelector("image").setAttribute("href", url(suffix, "body"));
    copy.querySelector("#door image").setAttribute("href", url(suffix, "door"));
    for (const [name, value] of Object.entries({ x, y, width, height })) copy.querySelector("#way").setAttribute(name, value);
    if (id !== "home") copy.querySelector("#handle").remove();
    Object.assign(copy.style, { left: 0, top: 0, width: "100%", height: "100%" });
    return copy;
  }
  let at = "home";
  function fly(login, id = "home") {
    const from = at; at = id;
    const old = document.querySelector(".boarding");
    if (calm()) return;
    old?.remove();
    const layer = document.createElement("div");
    layer.className = login ? "boarding opening" : "boarding"; layer.setAttribute("aria-hidden", "true");
    const copy = paint(scene.cloneNode(true), id);
    layer.append(copy); document.body.append(layer);
    const way = copy.querySelector("#way").getBoundingClientRect();
    // 换页：先盖住整屏，镜头沿机身从当前舱门滑到目标舱门
    let wait = 0;
    if (!login && from !== id) {
      wait = 700;
      const order = Object.keys(doors), side = Math.sign(order.indexOf(id) - order.indexOf(from));
      const last = paint(scene.cloneNode(true), from);
      layer.append(last);
      const slide = (el, a, b) => el.animate([{ translate: a }, { translate: b }],
        { duration: wait, easing: "cubic-bezier(.65,0,.35,1)", fill: "both" });
      slide(last, "0%", `${-side * 100}%`).onfinish = () => last.remove();
      slide(copy, `${side * 100}%`, "0%");
    }
    const time = 1100;
    copy.querySelector("#door").animate([shut, pop, open].map(transform => ({ transform })),
      { duration: time, delay: wait, fill: "both", easing: "ease-in-out" });
    copy.style.transformOrigin = `${way.left + way.width / 2}px ${way.top + way.height / 2}px`;
    copy.animate([{ transform: "none" }, { transform: "scale(9)" }],
      { duration: 600, delay: wait + time, fill: "forwards", easing: "ease-in" });
    layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, delay: wait + time + 450, fill: "forwards" })
      .onfinish = () => layer.remove();
  }
  watch(app, "hidden", () => {
    if (app.hidden) { close(); return; }
    if (!submitted) return;
    submitted = false;
    fly(true);
    gate.classList.remove("opening");
  });
  for (const id of ["home", "team", "mine", "stats"]) {
    watch(by(id), "aria-pressed", () => {
      if (!app.hidden && by(id).getAttribute("aria-pressed") === "true") { if (Date.now() - quiet > 200) fly(false, id); else at = id; }
    });
  }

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
        add(item, "time", String(row.published || "").replace(/^(\d{4})-(\d\d)-(\d\d)$/, "$1.$2.$3"));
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
      fade(updates);
      previous = document.querySelector("main:not([hidden])");
      fabHidden = fab.hidden;
      if (previous) previous.hidden = true;
      fab.hidden = true; updates.hidden = false;
      app.classList.add("reading"); link.setAttribute("aria-current", "page");
    }
    load();
  });
  document.querySelector("header nav").addEventListener("click", e => { const b = e.target.closest("button"); if (!b || updates.hidden) return; quiet = Date.now(); close(); setTimeout(() => fade(document.querySelector("main:not([hidden])"))); }, true);
  addEventListener("popstate", close, true);
})();
