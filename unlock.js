"use strict";
(() => {
  const by = id => document.getElementById(id);
  const form = by("loginForm"), gate = by("gate"), app = by("app"), note = by("notice");
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const watch = (el, attr, fn) => new MutationObserver(fn).observe(el, { attributes: true, attributeFilter: [attr] });
  let submitted = false;
  form.addEventListener("submit", () => { submitted = true; form.classList.add("opening"); });
  watch(form, "inert", () => { if (!form.inert) form.classList.remove("opening"); });
  watch(note, "hidden", () => {
    if (note.hidden || gate.hidden || !submitted) return;
    submitted = false;
    const panel = form.parentElement;
    panel.classList.remove("denied"); void panel.offsetWidth; panel.classList.add("denied");
  });
  // A350 舱门：先向外弹出，再向机头方向滑开，然后走进客舱
  watch(app, "hidden", () => {
    if (app.hidden || !submitted) return;
    submitted = false;
    if (calm()) return;
    const door = document.createElement("div");
    door.className = "a350"; door.setAttribute("aria-hidden", "true");
    door.innerHTML = '<div class="hole"><div class="leaf"><div class="porthole"></div><b></b></div></div>';
    document.body.append(door);
    const hole = door.firstChild, leaf = hole.firstChild;
    leaf.animate([
      { transform: "none" },
      { transform: "scale(1.07)", offset: .3 },
      { transform: "translateX(-112%) scale(1.07) rotateY(-18deg)" }
    ], { duration: 1300, delay: 250, fill: "forwards", easing: "ease-in-out" });
    hole.animate([{ transform: "none" }, { transform: "scale(9)" }],
      { duration: 800, delay: 1500, fill: "forwards", easing: "cubic-bezier(.6,0,.8,.4)" })
      .onfinish = () => door.remove();
  });
  // 换页：像舷窗一样由小到大展开
  for (const id of ["home", "team", "mine", "stats"]) {
    watch(by(id), "aria-pressed", () => {
      if (calm() || app.hidden || by(id).getAttribute("aria-pressed") !== "true") return;
      const page = document.querySelector("main:not([hidden])");
      page?.animate([
        { clipPath: "inset(60px 32% calc(100% - 420px) 32% round 140px)", opacity: .3 },
        { clipPath: "inset(0 0 0 0 round 0px)", opacity: 1 }
      ], { duration: 600, easing: "cubic-bezier(.3,.7,.2,1)" });
    });
  }
})();
