"use strict";
(() => {
  const by = id => document.getElementById(id);
  const form = by("loginForm"), gate = by("gate"), app = by("app"), updates = by("updates");
  const scene = gate.querySelector(".scene");
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const watch = (el, attr, fn) => new MutationObserver(fn).observe(el, { attributes: true, attributeFilter: [attr] });
  let submitted = false, rect;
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
  function fly() {
    const login = true, id = "home";
    const old = document.querySelector(".boarding");
    if (calm()) return;
    old?.remove();
    const layer = document.createElement("div");
    layer.className = login ? "boarding opening" : "boarding"; layer.setAttribute("aria-hidden", "true");
    const copy = paint(scene.cloneNode(true), id);
    layer.append(copy); document.body.append(layer);
    const way = copy.querySelector("#way").getBoundingClientRect();
    const wait = 0, time = 1100;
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
    fly();
    gate.classList.remove("opening");
  });
  // 换页：先在当前页关门，门后切换页面，镜头滑到目标舱门，再开门
  let replay = false;
  const order = Object.keys(doors);
  async function travel(button, from, to) {
    const layer = document.createElement("div");
    layer.className = "boarding"; layer.setAttribute("aria-hidden", "true");
    layer.style.pointerEvents = "auto";
    const first = paint(scene.cloneNode(true), from);
    first.querySelector("#door").style.transform = open;
    layer.append(first); document.body.append(layer);
    // 不想看动画时，点一下画面或按 Esc 直接跳过
    let fast = false;
    const skip = event => {
      if (event.type === "keydown" && event.key !== "Escape") return;
      fast = true; layer.getAnimations({ subtree: true }).forEach(a => a.finish());
    };
    layer.addEventListener("click", skip); addEventListener("keydown", skip);
    const run = (el, frames, duration, easing = "ease-in-out") => {
      const animation = el.animate(frames, { duration, easing, fill: "forwards" });
      if (fast) animation.finish();
      return animation.finished;
    };
    const move = (copy, list) => run(copy.querySelector("#door"), list.map(transform => ({ transform })), 550);
    let switched = false;
    const go = () => { if (switched) return; switched = true; replay = true; button.click(); replay = false; };
    try {
      await run(layer, [{ opacity: 0 }, { opacity: 1 }], 180);
      await move(first, [open, pop, shut]);
      const next = paint(scene.cloneNode(true), to);
      next.style.translate = "100%";
      layer.append(next);
      go();
      const side = Math.sign(order.indexOf(to) - order.indexOf(from));
      await Promise.all([
        run(first, [{ translate: "0%" }, { translate: `${-side * 100}%` }], 650),
        run(next, [{ translate: `${side * 100}%` }, { translate: "0%" }], 650)
      ]);
      first.remove();
      await move(next, [shut, pop, open]);
      const way = next.querySelector("#way").getBoundingClientRect();
      next.style.transformOrigin = `${way.left + way.width / 2}px ${way.top + way.height / 2}px`;
      await run(next, [{ transform: "none" }, { transform: "scale(9)" }], 500, "ease-in");
      await run(layer, [{ opacity: 1 }, { opacity: 0 }], 180);
    } finally { removeEventListener("keydown", skip); go(); layer.remove(); }
  }
  document.addEventListener("click", event => {
    const button = event.target.closest("#home,#team,#mine,#stats,#allPhotos");
    if (!button || replay || calm() || app.hidden || !updates.hidden) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    const to = button.id === "allPhotos" ? "team" : button.id;
    const from = document.querySelector("header nav button[aria-pressed=true]")?.id;
    if (!from || from === to) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (!document.querySelector(".boarding")) travel(button, from, to);
  }, true);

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
  document.querySelector("header nav").addEventListener("click", e => { const b = e.target.closest("button"); if (!b || updates.hidden) return; close(); setTimeout(() => fade(document.querySelector("main:not([hidden])"))); }, true);
  addEventListener("popstate", close, true);

  // 打开相册时从缩略图放大，关闭时缩回去
  const album = by("album"), nativeClose = album.close.bind(album);
  let thumb = null, closing = null;
  document.addEventListener("click", e => { thumb = e.target.closest(".card,.recent-photo,.hero-photo") || thumb; }, true);
  function small() {
    const box = album.getBoundingClientRect();
    const r = thumb?.isConnected && thumb.offsetParent ? (thumb.querySelector("img") || thumb).getBoundingClientRect() : null;
    if (!r?.width) return "scale(.5)";
    return `translate(${r.x + r.width / 2 - box.x - box.width / 2}px, ${r.y + r.height / 2 - box.y - box.height / 2}px) scale(${r.width / box.width}, ${r.height / box.height})`;
  }
  watch(album, "open", () => {
    if (album.open && !calm()) album.animate([{ transform: small(), opacity: .2 }, { transform: "none", opacity: 1 }],
      { duration: 320, easing: "cubic-bezier(.2,.7,.2,1)" });
  });
  album.close = () => {
    if (!album.open || closing) return;
    if (calm() || app.hidden) { nativeClose(); return; }
    closing = album.animate([{ transform: "none", opacity: 1 }, { transform: small(), opacity: 0 }],
      { duration: 260, easing: "ease-in", fill: "forwards" });
    closing.onfinish = () => { nativeClose(); closing.cancel(); closing = null; };
  };
  album.addEventListener("cancel", e => { e.preventDefault(); album.close(); });
})();
