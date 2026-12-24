"use strict";
const $ = id => document.getElementById(id);
const field = (form, name) => form.elements.namedItem(name);
const norm = s => s.trim().toUpperCase();
let session, aircrafts = [], version = "", mode = "home", selected;
let busy = false, noticeTimer, uploaded = {};
let tabCredential;
function setTabCredential(value) {
  tabCredential = value;
  try {
    if (value) sessionStorage.setItem("aircraftSession", JSON.stringify(value));
    else sessionStorage.removeItem("aircraftSession");
  } catch { /* 当前页面仍可使用内存里的会话。 */ }
}
function isTabCredential(value) {
  return typeof value?.username === "string" && value.username.length > 0 &&
    /^[0-9a-f]{64}$/.test(value.token);
}
try {
  const saved = JSON.parse(sessionStorage.getItem("aircraftSession"));
  if (isTabCredential(saved)) tabCredential = saved;
} catch {}

function authHeaders() {
  return tabCredential ? { Authorization: "Bearer " + tabCredential.token } : {};
}

function note(message, persistent = false) {
  clearTimeout(noticeTimer);
  const notice = $("notice");
  notice.textContent = message;
  notice.hidden = false;
  if (notice.showPopover) notice.showPopover();
  if (!persistent) noticeTimer = setTimeout(() => {
    if (notice.hidePopover) notice.hidePopover();
    notice.hidden = true;
  }, 5000);
}

function showPassword(visible) {
  $("loginPassword").type = visible ? "text" : "password";
  $("reveal").setAttribute("aria-pressed", String(visible));
  $("reveal").title = visible ? "隐藏密码" : "显示密码";
  $("reveal").setAttribute("aria-label", $("reveal").title);
}
$("reveal").onclick = () => showPassword($("loginPassword").type === "password");

function galleryFromPath() {
  const path = location.pathname.replace(/\/+$/, "");
  if (path === "/team" || path === "/mine" || path === "/stats") return path.slice(1);
  return "home";
}

function pagePath(view) {
  return view === "home" ? "/" : "/" + view;
}

function showLoginRoute(next = "home") {
  history.replaceState({ next }, "", "/login");
}

function syncRoute() {
  if (!session) {
    showLoginRoute(location.pathname === "/login" ? history.state?.next : galleryFromPath());
    return;
  }
  const next = galleryFromPath();
  if (location.pathname !== pagePath(next)) history.replaceState(null, "", pagePath(next));
  if (mode !== next) switchGallery(next);
}

function signOut() {
  showLoginRoute();
  statsMine = countPhotos = false;
  setTabCredential(null);
  session = null; aircrafts = []; version = ""; selected = null; mode = "home"; uploaded = {};
  document.querySelectorAll("dialog[open]").forEach(d => d.close());
  cancelAnimationFrame(queued);
  results = []; shown = 0; $("more").hidden = true;
  $("airlineFilter").value = ""; rebuildIndex();
  clearHome();
  addForm.reset(); clearFile();
  $("accountForm").reset(); $("editForm").reset();
  for (const id of ["who", "count", "summary", "albumTitle", "match"]) $(id).textContent = "";
  $("who").removeAttribute("title");
  $("grid").replaceChildren(); $("photos").replaceChildren(); $("search").value = "";
  $("app").hidden = true; $("gate").hidden = false;
  showPassword(false);
  $("loginForm").reset(); field($("loginForm"), "username").focus();
}

async function api(path, data, extra = {}) {
  const headers = { ...(path === "login" ? {} : authHeaders()), ...extra };
  if (data !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch("/api/" + path, { method: data === undefined ? "GET" : "POST",
    credentials: "same-origin", headers, body: JSON.stringify(data), cache: "no-store" });
  if (response.status === 401 && session && path !== "login") signOut();
  let result;
  try { result = await response.json(); }
  catch { throw new Error("图库没有返回有效数据，请检查网络连接并重试。"); }
  if (!response.ok) throw Object.assign(new Error(result.error || "请求失败"), { status: response.status });
  return { result, headers: response.headers };
}

async function run(job) {
  if (busy) return;
  busy = true;
  try { await job(); } catch (e) { note(e.message || "操作失败，请重试"); }
  finally { busy = false; }
}

function bindForm(id, job) {
  const f = $(id);
  f.onsubmit = event => {
    event.preventDefault();
    run(async () => {
      f.inert = true;
      const submit = f.querySelector(".primary");
      const label = submit.firstChild;
      const original = label.nodeValue;
      label.nodeValue = id === "loginForm" ? "登录中…" : "保存中…";
      try {
        await job(f);
      } finally {
        f.inert = false;
        label.nodeValue = original;
      }
    });
  };
}

function node(tag, text, className) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}
function picture(url, label, loading = "lazy") {
  const img = node("img");
  img.alt = label; img.loading = loading; img.src = url;
  return img;
}
const regOrder = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });
const byId = new Map(), byReg = new Map(), byCompact = new Map();
const pageSize = 32;
let sortedKey = "", sortedRows = [];
let catalog = [], results = [], shown = 0, queued = 0;
const airlineNames = [
  ["中国东方航空", "东航", "中国东航", "China Eastern", "MU"],
  ["中国南方航空", "南航", "中国南航", "China Southern", "CZ"],
  ["中国国际航空", "国航", "Air China", "CA"],
  ["国泰航空", "国泰", "Cathay Pacific", "CX"],
  ["全日空", "全日本空输", "ANA", "NH"],
  ["海南航空", "海航", "Hainan Airlines", "HU"],
  ["厦门航空", "厦航", "XiamenAir", "MF"],
  ["四川航空", "川航", "Sichuan Airlines", "3U"],
  ["上海航空", "上航", "Shanghai Airlines", "FM"]
];
function compactReg(value) {
  return String(value ?? "").normalize("NFKC").toLowerCase().replace(/[-‐‑‒–—−\s]/g, "");
}
const aliases = new Map();
for (const group of airlineNames) {
  const names = group.map(compactReg);
  for (const key of names) aliases.set(key, names);
}
// 搜索、计数和注册号查重共用一次整理的结果。仅在数据或账号变化时重建。
function rebuildIndex() {
  clearStats();
  byId.clear(); byReg.clear(); byCompact.clear();
  sortedKey = ""; sortedRows = [];
  const airlines = new Set();
  catalog = aircrafts.map(plane => {
    const reg = compactReg(plane.reg), line = compactReg(plane.airline);
    byId.set(plane.id, plane);
    byReg.set(norm(plane.reg), plane);
    if (!byCompact.has(reg)) byCompact.set(reg, plane);
    if (plane.airline) airlines.add(plane.airline);
    const model = compactReg(plane.model);
    const maker = model.includes("airbus") ? "空客 空中客车" : model.includes("boeing") ? "波音" : "";
    const codes = [["a350900", "a359"], ["a3501000", "a35k"], ["a330200", "332"], ["a330300", "333"],
      ["a320neo", "32n"], ["a321neo", "32q"], ["777300er", "77w"], ["7878", "788"], ["7879", "789"], ["737800", "738"]]
      .filter(([name]) => model.includes(name)).map(([, code]) => code);
    const uploaders = plane.photos.map(p => compactReg(p.uploader));
    const dates = plane.photos.map(p => compactReg(p.date)).join(" ");
    const search = [reg, model, maker, ...codes, ...uploaders, compactReg(plane.livery), ...(aliases.get(line) || [line])].join(" ");
    let date = "", myDate = "", firstMine = -1, mine = 0;
    plane.photos.forEach((photo, i) => {
      if (photo.date > date) date = photo.date;
      if (photo.uploader !== session.username) return;
      if (!mine) firstMine = i;
      mine++;
      if (photo.date > myDate) myDate = photo.date;
    });
    return { plane, reg, search, dates, date, myDate, firstMine, mine };
  });
  const select = $("airlineFilter"), old = select.value;
  select.replaceChildren(new Option("全部航司", ""), ...[...airlines].sort(regOrder.compare).map(a => new Option(a,a)));
  if (airlines.has(old)) select.value = old;
}
// 统计独立于搜索结果和分页，只统计至少有一张符合范围的照片的飞机。
const carrierLabels = new Map();
for (const group of airlineNames) {
  for (const name of group) carrierLabels.set(compactReg(name), group[0]);
}
function statsLabel(value, kind) {
  const clean = String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ");
  if (kind === "airline") return carrierLabels.get(compactReg(clean)) || clean || "未填航司";
  return clean || "未填型号";
}
function collectStats(rows, mine) {
  const planes = new Map();
  let photos = 0;
  for (const row of rows) {
    const count = mine ? row.mine : row.plane.photos.length;
    if (!count) continue;
    photos += count;
    const key = row.reg || "id:" + row.plane.id;
    let entry = planes.get(key);
    if (!entry) {
      entry = { plane: row.plane, cover: mine ? row.firstMine : 0, count: 0 };
      planes.set(key, entry);
    }
    entry.count += count;
  }
  const result = { aircraft: planes.size, photos };
  for (const kind of ["airline", "model"]) {
    const groups = new Map();
    for (const entry of planes.values()) {
      const label = statsLabel(entry.plane[kind], kind);
      const key = compactReg(label) || label;
      if (!groups.has(key)) groups.set(key, { label, photos: 0, planes: [] });
      const group = groups.get(key);
      group.planes.push(entry);
      group.photos += entry.count;
    }
    result[kind] = [...groups.values()];
  }
  return result;
}

let statsMine = false, countPhotos = false, statsData;
const charts = ["airline", "model"].map(kind => ({
  kind, plot: $(kind + "Plot"), pager: $(kind + "Pager"), detail: $(kind + "Detail"),
  start: 0, size: 0, selected: null
}));
const groupValue = g => countPhotos ? g.photos : g.planes.length;
function clearStats() {
  statsData = null;
  $("statsSummary").replaceChildren();
  for (const chart of charts) {
    chart.start = 0;
    chart.selected = null;
    chart.detail.hidden = true;
    for (const part of [chart.plot, chart.pager, chart.detail]) part.replaceChildren();
  }
}
function showRegistrations(chart) {
  const group = chart.selected;
  const detail = chart.detail;
  detail.replaceChildren();
  detail.hidden = !group;
  if (!group) return;
  const header = node("div", undefined, "bar");
  header.append(node("strong", group.label), node("span", group.planes.length + " 架 · " + group.photos + " 张"));
  const list = node("div", undefined, "registrations");
  const items = group.planes.slice().sort((a, b) => regOrder.compare(a.plane.reg, b.plane.reg));
  for (const { plane, cover, count } of items) {
    const link = node("button", plane.reg);
    link.setAttribute("aria-label", plane.reg + "，" + count + " 张，打开相册");
    link.onclick = () => openPhoto(plane, cover);
    list.append(link);
  }
  detail.append(header, list);
}
// 纵轴只用整数。两张图和各页共用同一刻度，柱高可直接比较。
function chartScale(max) {
  const power = 10 ** Math.floor(Math.log10(max / 4));
  const step = Math.max(1, Math.ceil([1, 2, 2.5, 5, 10].find(n => n * power >= max / 4) * power));
  return { step, top: Math.ceil(max / step) * step };
}
function chartSize(plot) {
  return Math.max(2, Math.min(9, Math.floor((plot.clientWidth - 34) / 86)));
}
function drawChart(chart) {
  const { kind, plot, pager } = chart;
  const groups = statsData[kind];
  const size = chart.size = chartSize(plot);
  const start = chart.start = Math.floor(chart.start / size) * size;
  const end = Math.min(start + size, groups.length);
  const unit = countPhotos ? "张" : "架";
  const { step, top } = statsData.scale;
  const axis = node("div", undefined, "chart-axis");
  axis.setAttribute("aria-hidden", "true");
  for (let tick = 0; tick <= top; tick += step) {
    const line = node("div");
    line.style.bottom = (100 * tick / top) + "%";
    line.append(node("span", String(tick)));
    axis.append(line);
  }
  const columns = node("div", undefined, "columns");
  const displayed = groups.slice(start, end);
  if (!displayed.includes(chart.selected)) chart.selected = null;
  for (const group of displayed) {
    const value = groupValue(group);
    const bar = node("button", undefined, "column");
    bar.setAttribute("aria-controls", chart.detail.id);
    bar.setAttribute("aria-expanded", String(chart.selected === group));
    bar.setAttribute("aria-label", group.label + "，" + value + " " + unit + "，查看注册号");
    const area = node("span", undefined, "column-space");
    const fill = node("span", undefined, "column-fill");
    fill.style.height = (100 * value / top) + "%";
    fill.append(node("b", String(value)));
    area.append(fill);
    const label = node("span", undefined, "column-label");
    const parts = kind === "model" && group.label.match(/^(AIRBUS|BOEING|COMAC|EMBRAER|BOMBARDIER|ATR)\s+(.+)$/i);
    if (parts) label.append(node("small", parts[1]), parts[2]);
    else label.textContent = group.label;
    bar.append(area, label);
    bar.onclick = () => {
      chart.selected = chart.selected === group ? null : group;
      for (const child of columns.children)
        child.setAttribute("aria-expanded", String(child === bar && !!chart.selected));
      showRegistrations(chart);
    };
    columns.append(bar);
  }
  plot.replaceChildren(axis, columns);
  showRegistrations(chart);
  pager.replaceChildren();
  if (groups.length <= size) return;
  function arrow(delta, disabled) {
    const btn = node("button");
    btn.setAttribute("aria-label", (delta < 0 ? "上一组" : "下一组") + (kind === "model" ? "机型" : "航司"));
    btn.disabled = disabled;
    btn.onclick = () => {
      chart.start += delta;
      drawChart(chart);
      const next = pager.querySelectorAll("button")[delta < 0 ? 0 : 1];
      (next.disabled ? pager.querySelector("button:enabled") : next).focus({ preventScroll: true });
    };
    return btn;
  }
  const range = node("span", (start + 1) + "–" + end + " / " + groups.length);
  range.setAttribute("aria-live", "polite");
  pager.append(range, arrow(-size, start === 0), arrow(size, end === groups.length));
}
function renderStats() {
  if (!statsData) statsData = collectStats(catalog, statsMine);
  const { aircraft, photos, airline, model } = statsData;
  for (const [id, pressed] of [["teamStats", !statsMine], ["myStats", statsMine],
    ["byAircraft", !countPhotos], ["byPhoto", countPhotos]]) {
    $(id).setAttribute("aria-pressed", String(pressed));
  }
  $("statsSummary").replaceChildren();
  for (const [n, label] of [[aircraft, "架飞机"], [airline.length, "家航司"], [model.length, "种机型"], [photos, "张照片"]]) {
    const item = node("span");
    item.append(node("b", String(n)), label);
    $("statsSummary").append(item);
  }
  $("statsContent").hidden = !aircraft;
  $("statsEmpty").hidden = !!aircraft;
  if (!aircraft) {
    $("statsEmpty").textContent = statsMine ? "你还没有上传照片。" : "团队还没有上传照片。";
    return;
  }
  $("countRule").textContent = countPhotos ? "每张照片计一次，按张数从多到少排列。" : "同一注册号只算一架，按架数从多到少排列。";
  for (const chart of charts) {
    statsData[chart.kind].sort((a,b) => groupValue(b) - groupValue(a) || regOrder.compare(a.label, b.label));
  }
  statsData.scale = chartScale(Math.max(groupValue(airline[0]), groupValue(model[0])));
  charts.forEach(drawChart);
}
function selectStats(mine, photos) {
  if (statsMine === mine && countPhotos === photos) return;
  if (statsMine !== mine) clearStats();
  else for (const chart of charts) {
    chart.start = 0;
    chart.selected = null;
  }
  statsMine = mine;
  countPhotos = photos;
  history.replaceState({ statsMine, countPhotos }, "", "/stats");
  renderStats();
}
$("teamStats").onclick = () => selectStats(false, countPhotos);
$("myStats").onclick = () => selectStats(true, countPhotos);
$("byAircraft").onclick = () => selectStats(statsMine, false);
$("byPhoto").onclick = () => selectStats(statsMine, true);
function resizeCharts() {
  if (mode !== "stats" || !statsData?.aircraft || $("app").hidden) return;
  for (const chart of charts) {
    if (chart.size !== chartSize(chart.plot)) {
      if (chart.selected) chart.start = statsData[chart.kind].indexOf(chart.selected);
      drawChart(chart);
    }
  }
}
if ("ResizeObserver" in window) {
  const observer = new ResizeObserver(resizeCharts);
  for (const chart of charts) observer.observe(chart.plot);
} else window.addEventListener("resize", resizeCharts);

// 首页只读取登录后返回的团队数据。首张固定为黑白封面，后面展示团队最近拍摄的 A350。
const coverPath = "/cover-a350.webp";
let slides = [], slideNumber = 0;
function clearHome() {
  slides = [];
  slideNumber = 0;
  $("heroFrame").replaceChildren();
  $("recentGrid").replaceChildren();
  $("slideControls").hidden = true;
}

function openPhoto(plane, index) {
  if (busy || !session || !byId.has(plane.id)) return;
  selected = plane.id;
  photoIndex = index;
  renderAlbum();
  album.showModal();
}

// 从首页点飞机：先到团队图库（含舱门动画），再打开这张照片
function openFromHome(plane, index) {
  $("team").click();
  const open = () => document.querySelector(".boarding") ? setTimeout(open, 100) : openPhoto(plane, index);
  open();
}
let slideShownAt = Date.now();
// 首页每 10 秒换一张；鼠标停在照片上、打开弹窗或切到别的标签页时暂停
setInterval(() => {
  if (slides.length < 2 || document.hidden || $("app").hidden || $("landing").hidden ||
      document.querySelector("dialog[open], .boarding, #heroStage:hover") ||
      matchMedia("(prefers-reduced-motion: reduce)").matches || Date.now() - slideShownAt < 10000) return;
  showSlide(slideNumber + 1);
  $("heroFrame").animate([{ translate: "8% 0", opacity: .2 }, { translate: "0 0", opacity: 1 }],
    { duration: 600, easing: "ease-out" });
}, 1000);
function showSlide(next) {
  slideShownAt = Date.now();
  slideNumber = slides.length ? (next + slides.length) % slides.length : 0;
  const entry = slides[slideNumber];
  const frame = $("heroFrame");
  const image = picture(entry ? entry.photo.url : coverPath,
    entry ? entry.plane.reg + " " + entry.plane.model : "雨后停机坪上的空客 A350", "eager");
  image.fetchPriority = "high";
  image.onerror = () => {
    if (!frame.contains(image)) return;
    if (entry) {
      slides.splice(slideNumber, 1);
      showSlide(slideNumber);
    } else {
      image.replaceWith(node("span", "A350 封面暂时无法加载"));
    }
  };
  if (entry) {
    const { plane, photo, index } = entry;
    const viewer = node("button", undefined, "hero-photo");
    viewer.setAttribute("aria-label", "打开 " + plane.reg + " 的相册");
    viewer.append(image);
    viewer.onclick = () => openFromHome(plane, index);
    const caption = node("span", plane.reg + " · " + photo.uploader + " · " + photo.date, "hero-credit");
    viewer.append(caption);
    frame.replaceChildren(viewer);
  } else {
    // 这张静态图没有注册号，不把它关联到其他飞机。
    frame.replaceChildren(image);
  }
  $("slideControls").hidden = slides.length < 2;
}
$("nextSlide").onclick = () => showSlide(slideNumber + 1);
$("prevSlide").onclick = () => showSlide(slideNumber - 1);
$("heroStage").onkeydown = event => {
  if (slides.length < 2) return;
  if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    event.preventDefault();
    const onImage = event.target.closest(".hero-photo");
    showSlide(slideNumber + (event.key === "ArrowRight" ? 1 : -1));
    if (onImage) ($("heroFrame").querySelector("button") || $("nextSlide")).focus({preventScroll:true});
  }
};

// 只保留最近的四项，避免为首页复制和排序整个图库。
function keepLatest(list, item) {
  const pos = list.findIndex(x => x.photo.date < item.photo.date);
  if (pos >= 0) list.splice(pos, 0, item);
  else if (list.length < 4) list.push(item);
  if (list.length > 4) list.pop();
}
function renderHome() {
  const recent = [], featured = [];
  for (const { plane, reg, date } of catalog) {
    if (!plane.photos.length) continue;
    const key = reg || "id:" + plane.id;
    const a350 = compactReg(plane.model).includes("a350");
    let latest;
    for (let index = plane.photos.length - 1; index >= 0; index--) {
      const photo = plane.photos[index];
      if (!latest && photo.date === date) latest = { plane, photo, index, key };
      if (a350 && photo.url && photo.url !== coverPath && !featured.some(x => x.photo.url === photo.url))
        keepLatest(featured, { plane, photo, index });
      if (!a350 && latest) break;
    }
    if (latest) {
      const prev = recent.findIndex(x => x.key === key);
      if (prev < 0) keepLatest(recent, latest);
      else if (recent[prev].photo.date < date) {
        recent.splice(prev, 1);
        keepLatest(recent, latest);
      }
    }
  }
  slides = [null, ...featured];
  showSlide(0);
  $("noRecent").hidden = !!recent.length;
  $("recentGrid").replaceChildren(...recent.map(({ plane, photo, index }) => {
    const card = node("button", undefined, "recent-photo");
    const image = picture(photo.url, "");
    image.decoding = "async";
    image.onerror = () => image.replaceWith(node("span", "照片加载失败", "recent-error"));
    const reg = node("strong", plane.reg);
    const date = node("time", photo.date);
    date.dateTime = photo.date;
    card.append(image, reg, date, node("span", plane.airline, "recent-airline"));
    card.onclick = () => openFromHome(plane, index);
    return card;
  }));
}

function makeCard(row) {
  const { plane, cover, count, date } = row;
  const card = node("button", undefined, "card");
  const photo = plane.photos[cover];
  const fallback = () => node("span", photo ? "封面加载失败" : "暂无照片", "cover");
  if (photo) {
    const image = picture(photo.url, "", row === results[0] ? "eager" : "lazy");
    image.decoding = "async";
    image.onerror = () => image.replaceWith(fallback());
    card.append(image);
  } else card.append(fallback());
  const reg = node("strong", plane.reg);
  const line = node("span", plane.airline, "carrier");
  const model = node("span", plane.model, "model");
  const paint = node("span", plane.livery || "", "paint");
  const last = node("time", date || "—", "latest");
  if (date) { last.dateTime = date; last.title = "最近拍摄 " + date; }
  const quantity = node("span", undefined, "quantity");
  quantity.innerHTML = '<svg aria-hidden="true"><use href="#stack"/></svg>';
  quantity.append(count + " 张");
  card.append(reg, line, model, paint, last, quantity);
  card.onclick = () => openPhoto(plane, cover);
  return card;
}
function appendCards(limit = pageSize) {
  const end = Math.min(results.length, shown + limit);
  const fragment = document.createDocumentFragment();
  while (shown < end) fragment.append(makeCard(results[shown++]));
  $("grid").append(fragment);
  $("more").hidden = shown >= results.length;
}
$("more").onclick = () => appendCards();
if ("IntersectionObserver" in window) {
  new IntersectionObserver(entries => {
    if (entries[0]?.isIntersecting && !$("more").hidden) appendCards();
  }, { rootMargin: "400px" }).observe($("more"));
}
// 切换排序或切换图库时才重新排序，连续输入只需依次过滤。
function orderedRows(mine, order) {
  const key = mode + "/" + order;
  if (key === sortedKey) return sortedRows;
  sortedRows = [];
  for (const item of catalog) {
    if (mine && !item.mine) continue;
    sortedRows.push({
      plane: item.plane, reg: item.reg, search: item.search, dates: item.dates,
      count: mine ? item.mine : item.plane.photos.length,
      cover: mine ? item.firstMine : 0,
      date: mine ? item.myDate : item.date
    });
  }
  sortedRows.sort((a, b) => {
    if (order === "count" && b.count !== a.count) return b.count - a.count;
    if (order === "date" && b.date !== a.date) return a.date < b.date ? 1 : -1;
    return regOrder.compare(a.plane.reg, b.plane.reg);
  });
  sortedKey = key;
  return sortedRows;
}
function render(keepPosition = false) {
  cancelAnimationFrame(queued);
  const stats = mode === "stats", home = mode === "home";
  $("landing").hidden = !home;
  $("statistics").hidden = !stats;
  $("gallery").hidden = stats || home;
  document.querySelector("[data-add]").hidden = stats || home;
  $("who").textContent = $("who").title = session.username;
  for (const id of ["home", "team", "mine", "stats"]) $(id).setAttribute("aria-pressed", String(id === mode));
  if (stats || home) {
    $("more").hidden = true;
    if (home) renderHome();
    else renderStats();
    return;
  }
  const mine = mode === "mine";
  const terms = $("search").value.trim().split(/\s+/).map(compactReg).filter(Boolean);
  const query = terms.join(""), airline = $("airlineFilter").value, order = $("order").value;
  $("title").textContent = mine ? "我的图库" : "团队图库";
  let total = 0;
  const exact = [], prefix = [], other = [];
  for (const row of orderedRows(mine, order)) {
    if (airline && row.plane.airline !== airline) continue;
    if (!terms.every(term => row.search.includes(term) ||
        (/^20\d\d(\d\d){0,2}$/.test(term) && row.dates.includes(term)))) continue;
    if (query && row.reg === query) exact.push(row);
    else if (query && (row.reg.startsWith(query) || row.reg.endsWith(query))) prefix.push(row);
    else other.push(row);
    total += row.count;
  }
  results = exact.concat(prefix, other);
  $("count").textContent = results.length + " 架飞机 · " + total + " 张照片";
  const initial = keepPosition ? Math.max(pageSize, shown) : pageSize;
  shown = 0;
  $("grid").replaceChildren();
  appendCards(initial);
  $("empty").hidden = results.length > 0;
  if (!results.length) {
    const filtered = query || airline;
    $("clearSearch").hidden = !filtered;
    $("emptyTitle").textContent = filtered ? "没找到匹配的飞机" : mine ? "你还没上传照片" : "还没有飞机";
    $("emptyHint").textContent = filtered ? "换个关键词，或清除筛选再试。" :
      "点「新增飞机」输入注册号，已有记录可以直接补照片。";
  }
}
function setView(view) {
  $("grid").classList.toggle("list", view === "rows");
  for (const id of ["tiles","rows"]) $(id+"View").setAttribute("aria-pressed", String(id === view));
}
for (const view of ["tiles","rows"]) $(view+"View").onclick = () => {
  setView(view);
  try { localStorage.setItem("galleryView",view); } catch {}
};
try { setView(localStorage.getItem("galleryView") || "tiles"); } catch {}
$("airlineFilter").onchange = $("order").onchange = () => render();
function active() { return byId.get(selected); }
function action(label, job, disabled = false) {
  const b = node("button", label); b.disabled = disabled; b.onclick = () => run(job); return b;
}
function renderAlbum() {
  const a = active();
  if (!a) { $("album").close(); return; }
  $("albumTitle").textContent = a.reg;
  $("summary").textContent = [a.model, a.airline, a.livery].filter(Boolean).join(" · ");
  $("delPlane").disabled = a.photos.some(p => p.uploader !== session.username);
  $("delPlane").title = $("delPlane").disabled ? "含其他成员的照片" : "";
  const host = $("photos");
  host.replaceChildren();
  const total = a.photos.length;
  if (!total) { host.textContent = "暂无照片"; return; }

  photoIndex = Math.min(photoIndex, total - 1);
  const index = photoIndex, p = a.photos[index];
  const fig = node("figure"), stage = node("div", undefined, "photo-stage");
  const photo = picture(p.url, a.reg + "，" + p.date, "eager");
  photo.draggable = false;
  let start;
  stage.addEventListener("touchstart", e => {
    start = e.touches.length === 1 && !e.target.closest("button") ? e.touches[0] : null;
  }, {passive:true});
  stage.addEventListener("touchcancel", () => { start = null; });
  stage.addEventListener("touchend", e => {
    if (!start || e.touches.length || total < 2 || busy) return;
    const dx = e.changedTouches[0].clientX - start.clientX;
    const dy = e.changedTouches[0].clientY - start.clientY;
    start = null;
    if (Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(dy)*1.6) return;
    pressedBlank = false;
    photoIndex = (index + (dx < 0 ? 1 : -1) + total) % total;
    renderAlbum();
  }, {passive:true});
  photo.onerror = () => photo.replaceWith(node("span", "照片加载失败，请重新打开相册"));
  stage.append(photo);
  fig.append(stage);
  if (total > 1) {
    const controls = node("div", undefined, "photo-pages");
    function control(parent, label, target, key) {
      const button = node("button");
      button.type = "button";
      button.dataset.photoControl = key;
      button.setAttribute("aria-label", label);
      button.onclick = () => {
        if (busy) return;
        photoIndex = (target + total) % total;
        renderAlbum();
        host.querySelector('[data-photo-control="' + key + '"]')?.focus({ preventScroll: true });
      };
      parent.append(button);
      return button;
    }
    control(stage, "上一张照片", index - 1, "prev");
    control(stage, "下一张照片", index + 1, "next");
    // 只创建当前照片附近的缩略图，长相册也保持一行。
    const windowSize = window.matchMedia("(max-width: 600px)").matches ? 5 : 7;
    const left = Math.max(0, Math.min(index - Math.floor(windowSize / 2), total - windowSize));
    for (let i = left; i < Math.min(total, left + windowSize); i++) {
      const button = control(controls, "查看第 " + (i + 1) + " 张照片", i, String(i));
      const thumb = picture(a.photos[i].url, "");
      thumb.onerror = () => thumb.replaceWith(String(i+1));
      button.append(thumb);
      if (i === index) button.setAttribute("aria-current", "true");
    }
    fig.append(controls);
  }
  const caption = node("figcaption");
  const credit = node("span");
  credit.setAttribute("aria-live", "polite");
  credit.append(node("b", (index + 1) + " / " + total), "　" + p.uploader + " 上传 · ");
  credit.append(node("time", "拍摄于 " + p.date));
  caption.append(credit,
    action("下载原图", () => download(p, a.reg)), action("删除照片", async () => {
      if (confirm("从图库删除这张照片？")) await save(draft => draft.find(x => x.id === a.id).photos.splice(index, 1));
    }, p.uploader !== session.username));
  fig.append(caption);
  host.append(fig);
}
let photoIndex = 0;
const album = $("album");
function albumBlank(target) {
  return target === album || target.matches("#photos, #photos figure, .photo-stage, .photo-pages, #album .bar, #album .actions, #photos figcaption");
}
let pressedBlank = false;
album.addEventListener("pointerdown", event => { pressedBlank = albumBlank(event.target); });
album.addEventListener("click", event => {
  if (!busy && pressedBlank && albumBlank(event.target)) album.close();
  pressedBlank = false;
});
album.addEventListener("keydown", event => {
  const key = { ArrowLeft: "prev", ArrowRight: "next" }[event.key];
  const button = key && album.querySelector('[data-photo-control="' + key + '"]');
  if (button && !busy) { event.preventDefault(); button.click(); }
});
async function refresh() {
  const r = await api("aircrafts");
  const username = r.headers.get("X-Gallery-User");
  if (!username && !tabCredential) throw new Error("请确认登录更新包的前后端文件已一起部署");
  session = { username: username ? decodeURIComponent(username) : tabCredential.username };
  aircrafts = r.result; version = r.headers.get("X-Gallery-Version");
  rebuildIndex(); render(true);
  if ($("album").open) renderAlbum();
  if ($("add").open) matchReg();
}
async function save(change) {
  const before = aircrafts, draft = structuredClone(before);
  change(draft);
  aircrafts = draft;
  try {
    const r = await api("aircrafts", draft, { "X-Gallery-Version": version });
    version = r.headers.get("X-Gallery-Version");
  } catch (err) {
    if (session) {
      aircrafts = before;
      if (err.status === 409 || !err.status) {
        if ($("edit").open) $("edit").close();
        await refresh();
      }
    }
    throw err;
  }
  rebuildIndex(); render(true); if ($("album").open) renderAlbum();
}
async function enter(next = galleryFromPath()) {
  if (next !== "updatelog") mode = next;
  await refresh();
  if (next === "updatelog") {
    location.replace("/updatelog");
    return;
  }
  history.replaceState(next === "stats" ? { statsMine, countPhotos } : null, "", pagePath(next));
  syncRoute();
  $("gate").hidden = true; $("app").hidden = false;
  resizeCharts();
}
bindForm("loginForm", async f => {
  const next = loginTarget();
  const values = Object.fromEntries(new FormData(f));
  const { result } = await api("login", { ...values, remember: true });
  const legacy = isTabCredential(result);
  setTabCredential(legacy ? { username: result.username, token: result.token } : null);
  try {
    await enter(next);
  } catch (error) {
    if (legacy || error.status !== 401) throw error;
    // Cookie 登录成功但图库没收到 Cookie，只重试一次标签页会话。
    const retry = await api("login", { ...values, remember: false });
    if (!isTabCredential(retry.result)) throw new Error("图库未收到登录凭证，请检查此站点的 Cookie 设置");
    setTabCredential({ username: retry.result.username, token: retry.result.token });
    await enter(next);
  } finally {
    showPassword(false);
    field(f, "password").value = "";
  }
  if (tabCredential) note("已在本标签页登录");
});
$("logout").onclick = () => run(async () => { await api("logout", {}); signOut(); });
$("settings").onclick = () => {
  const f = $("accountForm"); f.reset(); field(f, "newUsername").value = session.username; $("account").showModal();
};
bindForm("accountForm", async f => {
  await api("change-password", { ...Object.fromEntries(new FormData(f)), oldUsername: session.username });
  f.reset(); signOut(); note("账号已更新，请重新登录");
});
function switchGallery(next) {
  if (mode === next) return;
  mode = next;
  if (next === "stats") {
    clearStats();
    statsMine = history.state?.statsMine === true;
    countPhotos = history.state?.countPhotos === true;
  }
  render();
  if (mode === "stats" || mode === "home") return;

}
for (const id of ["home", "team", "mine", "stats"]) {
  $(id).onclick = () => {
    if (mode === id) return;
    history.pushState(id === "stats" ? { statsMine: mode === "mine", countPhotos } : null, "", pagePath(id));
    switchGallery(id);
    window.scrollTo(0, 0);
  };
}
$("allPhotos").onclick = event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  $("search").value = $("airlineFilter").value = "";
  $("team").click();
};
window.addEventListener("popstate", () => {
  document.querySelectorAll("dialog[open]").forEach(dialog => dialog.close());
  syncRoute();
});
$("search").oninput = () => {
  cancelAnimationFrame(queued);
  queued = requestAnimationFrame(() => { if (session) render(); });
};
$("clearSearch").onclick = () => {
  $("search").value = ""; $("airlineFilter").value = "";
  render();
  $("search").focus();
};
document.addEventListener("keydown", event => {
  if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  if ($("gallery").hidden || $("app").hidden || document.querySelector("dialog[open]") || event.target.matches?.("input, textarea")) return;
  event.preventDefault();
  $("search").focus();
  $("search").select();
});
document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => { if (!busy) b.closest("dialog").close(); });
document.querySelectorAll("dialog").forEach(d => d.oncancel = e => { if (busy) e.preventDefault(); });
function matchReg() {
  const reg = norm(field($("addForm"), "reg").value);
  const a = byReg.get(reg) || byCompact.get(compactReg(reg));
  $("details").hidden = $("details").disabled = !!a;
  $("match").textContent = a ? [a.reg, a.model, a.airline].join(" · ") + "，已收录。" : "";
  $("addTitle").textContent = a ? "补充照片" : "新增飞机";
  return a;
}
const addForm = $("addForm");
field(addForm, "reg").oninput = matchReg;
let localURL;
function clearFile() {
  if (localURL) URL.revokeObjectURL(localURL);
  localURL = null;
  $("selectedPhoto").removeAttribute("src");
  $("selectedPhoto").hidden = true;
  $("filename").textContent = "选择照片";
  $("filesize").textContent = "JPG、PNG 或 WebP，最大 19 MiB";
  uploaded = {};
}
$("file").onchange = () => {
  clearFile();
  const file = $("file").files[0];
  if (!file) return;
  $("filename").textContent = file.name;
  $("filesize").textContent = (file.size / 1048576).toFixed(2) + " MiB · 点击更换";
  if (file.size > 19 * 1048576) { $("filesize").textContent = "超过 19 MiB，请换一张"; return; }
  if (!["image/jpeg","image/png","image/webp"].includes(file.type)) return;
  localURL = URL.createObjectURL(file);
  $("selectedPhoto").src = localURL;
  $("selectedPhoto").hidden = false;
};
$("add").addEventListener("close", () => { if (!$("add").open) clearFile(); });
function openAdd(reg = "") {
  if (busy) return;
  addForm.reset(); clearFile();
  field(addForm, "reg").value = reg;
  const now = new Date();
  field(addForm, "date").value = new Date(+now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  matchReg(); $("add").showModal();
  $("add").scrollTop = 0;
}
document.querySelector("[data-add]").onclick = () => openAdd();
$("appendPhoto").onclick = () => openAdd(active().reg);
async function preview(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch { throw new Error("无法读取这张照片，请换一张清晰完整的图片。"); }
  try {
    const ratio = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * ratio)); c.height = Math.max(1, Math.round(bmp.height * ratio));
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((resolve, reject) => c.toBlob(b => b ? resolve(b) : reject(new Error("压缩失败")),
      "image/jpeg", 0.82));
  } finally { bmp.close(); }
}
function showUploadProgress(stage, percent) {
  const panel = $("uploadProgress");
  const first = panel.hidden;
  panel.hidden = false;
  $("uploadSubmit").hidden = true;
  if ($("uploadStage").textContent !== stage) $("uploadStage").textContent = stage;
  $("uploadPercent").textContent = percent + "%";
  $("uploadBar").value = percent;
  if (first) panel.scrollIntoView({ block: "nearest" });
}

function upload(blob, name, kind, report) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("file", blob, name);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload");
    xhr.responseType = "json";
    xhr.timeout = 300000;
    for (const [key, value] of Object.entries(authHeaders())) xhr.setRequestHeader(key, value);
    const sending = "正在上传" + kind;
    report(sending, 0);
    xhr.upload.onprogress = event => {
      if (event.lengthComputable && event.total > 0) {
        report(sending, Math.min(1, event.loaded / event.total));
      }
    };
    xhr.upload.onload = () => report("等待图床确认" + kind, 1);
    xhr.onerror = () => reject(new Error(kind + "上传中断，请检查网络后重试"));
    xhr.ontimeout = () => reject(new Error(kind + "上传超时，请重试"));
    xhr.onabort = () => reject(new Error("上传已取消"));
    xhr.onload = () => {
      if (xhr.status === 401) signOut();
      const result = xhr.response;
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(result?.error || kind + "上传失败（HTTP " + xhr.status + "）"));
      } else if (typeof result?.url !== "string" || !result.url) {
        reject(new Error("图床未返回" + kind + "地址，请重试"));
      } else {
        resolve(result.url);
      }
    };
    xhr.send(form);
  });
}

async function transferPhotos(file) {
  if (uploaded.file !== file) uploaded = { file };
  if (uploaded.originalUrl && uploaded.url) return;
  if (!uploaded.url) {
    showUploadProgress("正在压缩预览图", 0);
    const thumbnail = await preview(file);
    uploaded.previewSize = thumbnail.size;
    uploaded.url = await upload(thumbnail, "preview.jpg", "预览图", (stage, ratio) => {
      report(stage, thumbnail.size * ratio);
    });
  }
  uploaded.originalUrl = await upload(file, file.name, "原图", (stage, ratio) => {
    report(stage, uploaded.previewSize + file.size * ratio);
  });
  // 预览图和原图按大小加权，最后 5% 留给图床确认和图库保存。
  function report(stage, bytes) {
    const total = uploaded.previewSize + file.size;
    showUploadProgress(stage, 5 + Math.floor(90 * bytes / total));
  }
}

bindForm("addForm", async f => {
  const values = Object.fromEntries(new FormData(f)), file = values.file, reg = norm(values.reg);
  const found = matchReg();
  if (!compactReg(reg) || (!found && (!values.model?.trim() || !values.airline?.trim()))) throw new Error("请填写飞机信息");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("请选择 JPG、PNG 或 WebP");
  if (!file.size) throw new Error("照片文件为空，请重新选择");
  if (file.size > 19 * 1024 * 1024) throw new Error("单张照片不能超过 19 MiB");
  try {
    await transferPhotos(file);
    showUploadProgress("正在保存到图库", 98);
    const photo = { url: uploaded.url, originalUrl: uploaded.originalUrl, uploader: session.username, date: values.date };
    await save(draft => {
      let a = found && draft.find(x => x.id === found.id);
      if (!a) {
        a = { id: crypto.randomUUID(), reg, model: values.model.trim(), airline: values.airline.trim(),
          livery: values.livery.trim(), photos: [] };
        draft.push(a);
      }
      if (!a.photos.some(p => p.url === photo.url && p.uploader === photo.uploader && p.date === photo.date))
        a.photos.push(photo);
    });
    if ($("album").open && found?.id === selected) {
      const idx = active().photos.findIndex(x => x.url === photo.url && x.uploader === photo.uploader && x.date === photo.date);
      if (idx >= 0) { photoIndex = idx; renderAlbum(); }
    }
    uploaded = {};
    showUploadProgress("已保存到图库", 100);
    await new Promise(resolve => setTimeout(resolve, 550));
    $("add").close();
    note("已保存");
  } finally {
    $("uploadProgress").hidden = true;
    $("uploadSubmit").hidden = false;
  }
});
async function download(p, reg) {
  const url = p.originalUrl || p.url;
  const r = await fetch(url, { credentials: "omit" });
  if (!r.ok) throw new Error("下载失败（" + r.status + "）");
  const blob = await r.blob(), href = URL.createObjectURL(blob);
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[blob.type] ||
    new URL(url).pathname.split("/").pop().match(/\.(\w{1,5})$/)?.[1] || "jpg";
  const link = node("a"); link.href = href; link.download = reg + "-" + p.date + "." + ext;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(href), 30000);
}
$("editPlane").onclick = () => {
  if (busy) return;
  const f = $("editForm");
  for (const key of ["reg", "model", "airline", "livery"]) field(f, key).value = active()[key];
  $("edit").showModal();
};
bindForm("editForm", async f => {
  const info = Object.fromEntries(new FormData(f));
  for (const key of Object.keys(info)) info[key] = info[key].trim();
  info.reg = norm(info.reg);
  if (!compactReg(info.reg)) throw new Error("请填写注册号");
  if (aircrafts.some(a => a.id !== selected && compactReg(a.reg) === compactReg(info.reg))) throw new Error("该注册号已存在");
  await save(draft => Object.assign(draft.find(a => a.id === selected), info)); $("edit").close();
});
$("delPlane").onclick = () => run(async () => {
  if (confirm("删除 " + active().reg + " 及其图库照片记录？"))
    await save(draft => draft.splice(draft.findIndex(a => a.id === selected), 1));
});
function loginTarget() {
  const next = history.state?.next;
  return ["team", "mine", "updatelog", "stats"].includes(next) ? next : "home";
}
if (location.pathname === "/login" && new URLSearchParams(location.search).get("next") === "updatelog") {
  showLoginRoute("updatelog");
}
mode = galleryFromPath();
if (mode === "stats") {
  statsMine = history.state?.statsMine === true;
  countPhotos = history.state?.countPhotos === true;
}
$("gate").hidden = true;
run(async () => {
  try {
    await enter(location.pathname === "/login" ? loginTarget() : mode);
  } catch (error) {
    if (error.status === 401) setTabCredential(null);
    $("gate").hidden = false;
    syncRoute();
    if (error.status !== 401) throw error;
  } finally { $("loading").hidden = true; }
});
