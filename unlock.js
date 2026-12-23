"use strict";
(() => {
  const by = id => document.getElementById(id);
  const form = by("loginForm"), input = by("loginPassword"), bench = by("keyBench");
  const gate = by("gate"), app = by("app"), note = by("notice");
  // 齿形只看字符位置，不看密码内容，旁人无法从钥匙反推密码
  const depth = [12, 5, 15, 8, 3, 13, 9, 16, 6, 11, 4, 14, 7, 10];
  let last = 0, timer, submitted = false;
  function cut() {
    const n = Math.min(input.value.length, depth.length);
    let d = "M70 36H292L306 46L292 62";
    for (let i = depth.length - 1; i >= 0; i--) {
      const x = 90 + i * 14, y = i < n ? 62 - depth[i] : 62;
      d += `L${x + 13} 62L${x + 10} ${y}H${x + 4}L${x + 1} 62`;
    }
    by("blade").setAttribute("d", d + "H70Z");
    by("wheelAt").style.transform = `translateX(${97 + Math.max(n - 1, 0) * 14}px)`;
    if (n > last) {
      bench.classList.add("grinding");
      clearTimeout(timer);
      timer = setTimeout(() => bench.classList.remove("grinding"), 350);
      spark(97 + (n - 1) * 14);
    }
    last = n;
  }
  function spark(x) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (let i = 0; i < 7; i++) {
      const s = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      s.setAttribute("r", "1.8"); s.setAttribute("fill", "#fff1a8");
      bench.append(s);
      const dx = (Math.random() - .5) * 70, dy = Math.random() * 30 - 12;
      s.animate([{ transform: `translate(${x}px,64px)`, opacity: 1 },
        { transform: `translate(${x + dx}px,${64 + dy}px)`, opacity: 0 }], 350)
        .onfinish = () => s.remove();
    }
  }
  input.addEventListener("input", cut);
  form.addEventListener("submit", () => { submitted = true; bench.classList.add("unlocking"); });
  // script.js 会在提交结束后清空密码，这里跟着复位
  new MutationObserver(() => {
    if (!form.inert) { bench.classList.remove("unlocking"); cut(); }
  }).observe(form, { attributes: true, attributeFilter: ["inert"] });
  new MutationObserver(() => {
    if (note.hidden || gate.hidden || !submitted) return;
    submitted = false;
    const panel = form.parentElement;
    panel.classList.remove("denied"); void panel.offsetWidth; panel.classList.add("denied");
  }).observe(note, { attributes: true, attributeFilter: ["hidden"] });
  new MutationObserver(() => {
    if (app.hidden || !submitted) return;
    submitted = false;
    const doors = document.createElement("div");
    doors.className = "hangar"; doors.setAttribute("aria-hidden", "true");
    doors.append(document.createElement("i"), document.createElement("i"));
    document.body.append(doors);
    setTimeout(() => doors.remove(), 1700);
  }).observe(app, { attributes: true, attributeFilter: ["hidden"] });
  cut();
})();
