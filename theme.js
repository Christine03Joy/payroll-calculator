/* Day / Night mode and the animated money backgrounds. */
(function () {
  "use strict";
  const root = document.documentElement, bg = document.getElementById("bg"), btn = document.getElementById("themeBtn");
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function build() {
    const narrow = window.innerWidth < 700;
    const count = narrow ? 14 : 28;
    let html = "";
    for (let i = 0; i < count; i++) {
      const s = rnd(0.7, 1.35).toFixed(2);
      const dur = rnd(11, 24);
      const delay = -rnd(0, dur);          // negative = already mid-fall when the page opens
      const left = rnd(-2, 98).toFixed(1);
      const dx = Math.round(rnd(-90, 90));
      // day: falling bills (most), coins, and $ signs
      const kind = Math.random();
      const inner = kind < 0.62 ? '<b class="bill"></b>' : kind < 0.82 ? '<b class="coin">$</b>' : '<b class="dsign">$</b>';
      html += '<i class="f day" style="left:' + left + "%;--s:" + s + ";--dx:" + dx + "px;--rot:" + Math.round(rnd(15, 60)) + "deg;--flip:" +
        pick([180, 360, 540]) + "deg;animation-duration:" + dur.toFixed(1) + "s;animation-delay:" + delay.toFixed(1) + 's">' +
        inner.replace("<b ", '<b style="animation-duration:' + rnd(2.2, 5).toFixed(1) + "s;animation-delay:-" + rnd(0, 3).toFixed(1) + 's" ') + "</i>";
      // night: glowing $ signs floating upward
      const hue = pick(["#4ade80", "#4ade80", "#86efac", "#fcd34d", "#34d399"]);
      const dur2 = rnd(14, 30), delay2 = -rnd(0, dur2);
      html += '<i class="f night" style="left:' + rnd(0, 97).toFixed(1) + "%;--s:" + rnd(0.6, 2.1).toFixed(2) + ";--dx:" + Math.round(rnd(-70, 70)) + "px;--hue:" + hue +
        ";animation-duration:" + dur2.toFixed(1) + "s;animation-delay:" + delay2.toFixed(1) + 's"><b style="animation-duration:' + rnd(3, 6).toFixed(1) + "s;animation-delay:-" + rnd(0, 3).toFixed(1) + 's">$</b></i>';
    }
    bg.innerHTML = html;
  }

  function apply(t) {
    root.setAttribute("data-theme", t);
    btn.textContent = t === "night" ? "Day mode" : "Night mode";
  }
  btn.addEventListener("click", () => {
    const next = root.getAttribute("data-theme") === "night" ? "day" : "night";
    apply(next);
    try { localStorage.setItem("payrollTheme", next); } catch (e) {}
  });

  build();
  apply(root.getAttribute("data-theme") || "day");
})();
