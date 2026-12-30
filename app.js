/* © 2026 Christine Joy Portuguez. All rights reserved. */
(function () {
  "use strict";
  const C = window.PayCalc;
  const $ = (id) => document.getElementById(id);
  const KEY = "payrollApp.v1";
  const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  /* ================= state ================= */
  function defaults() {
    return {
      employees: [],
      settings: { company: "", client: "", prefix: "INV", nextNo: 1, weekStart: 0, bankCents: 61, rate4: 639000 },
      draft: { start: "", end: "", mode: "daily", hours: {}, totals: {}, rateStr: "63.90", rateSource: "", invoiceDate: "", invoiceNo: "", editingId: "" },
      history: [],
    };
  }
  let S = load();
  // Fill in anything missing and upgrade older saved data (hours used to be a list of 7 days).
  function normalize(d) {
    const base = defaults();
    const s = { ...base, ...d, settings: { ...base.settings, ...d.settings }, draft: { ...base.draft, ...d.draft }, history: d.history || [] };
    if (!s.draft.hours || typeof s.draft.hours !== "object") s.draft.hours = {};
    if (!s.draft.totals || typeof s.draft.totals !== "object") s.draft.totals = {};
    if (s.draft.mode !== "total") s.draft.mode = "daily";
    if (s.draft.start && !s.draft.end) s.draft.end = addDaysISO(s.draft.start, 6);
    Object.keys(s.draft.hours).forEach((id) => {
      const h = s.draft.hours[id];
      if (Array.isArray(h)) {
        const m = {};
        h.forEach((v, i) => { if (v && s.draft.start) m[addDaysISO(s.draft.start, i)] = v; });
        s.draft.hours[id] = m;
      }
    });
    return s;
  }
  function addDaysISO(iso, n) { const [y, m, d] = iso.split("-").map(Number); const x = new Date(y, m - 1, d + n); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); }
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || "null");
      if (d && d.employees) return normalize(d);
    } catch (e) {}
    return defaults();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { toast("Could not save: browser storage is full or blocked.", true); }
  }
  // Ask the browser not to clear saved data automatically.
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();

  let toastTimer;
  function toast(msg, isErr) {
    const t = $("toast");
    t.textContent = msg; t.className = "toast" + (isErr ? " err" : "");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.textContent = ""), 4000);
  }
  function setMsg(id, msg, ok) { const el = $(id); el.textContent = msg || ""; el.className = "msg" + (msg ? (ok ? " ok" : " err") : ""); }

  /* ================= dates ================= */
  const pad = (n) => String(n).padStart(2, "0");
  const toISO = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  function fromISO(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
  function addDays(iso, n) { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
  function defaultStart() {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() - S.settings.weekStart + 7) % 7));
    return toISO(d);
  }
  const longDate = (iso) => { const d = fromISO(iso); return MONTHS[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear(); };
  const MAX_DAYS = 62;
  function periodLabel(start, end) {
    const a = fromISO(start), b = fromISO(end || start);
    if (a.getFullYear() === b.getFullYear())
      return MONTHS[a.getMonth()] + " " + a.getDate() + " – " + MONTHS[b.getMonth()] + " " + b.getDate() + ", " + b.getFullYear();
    return longDate(start) + " – " + longDate(end);
  }
  function dayCount(start, end) { return Math.round((fromISO(end) - fromISO(start)) / 86400000) + 1; }
  // Problem with the chosen dates, or "" if fine.
  function periodError() {
    const { start, end } = S.draft;
    if (!start || !end) return "Choose a start date and an end date.";
    const n = dayCount(start, end);
    if (n < 1) return "The end date must be on or after the start date.";
    if (n > MAX_DAYS) return "The period is longer than " + MAX_DAYS + " days. Please check the dates.";
    return "";
  }
  // Every date in the chosen period, as YYYY-MM-DD.
  function periodDays() {
    if (periodError()) return [];
    const out = [], n = dayCount(S.draft.start, S.draft.end);
    for (let i = 0; i < n; i++) out.push(addDays(S.draft.start, i));
    return out;
  }
  const shortDay = (iso) => { const d = fromISO(iso); return DAY_NAMES[d.getDay()].slice(0, 3) + " " + MONTHS[d.getMonth()].slice(0, 3) + " " + d.getDate(); };
  if (!S.draft.start) S.draft.start = defaultStart();
  if (!S.draft.end) S.draft.end = addDays(S.draft.start, 6);
  if (!S.draft.invoiceDate) S.draft.invoiceDate = toISO(new Date());

  /* ================= core: build the current payroll ================= */
  const active = () => S.employees.filter((e) => e.active);
  function hoursOf(id) { if (!S.draft.hours[id]) S.draft.hours[id] = {}; return S.draft.hours[id]; }

  function current() {
    const rows = [], invalid = [], days = periodDays();
    active().forEach((e) => {
      let seconds = 0;
      if (S.draft.mode === "total") {                       // one total typed per employee
        const p = C.parseDuration(S.draft.totals[e.id]);
        if (p.ok) seconds = p.seconds; else invalid.push(e.name + " (total hours)");
      } else {                                              // sum of the daily hours
        const h = hoursOf(e.id);
        days.forEach((d) => {
          const p = C.parseDuration(h[d]);
          if (p.ok) seconds += p.seconds; else invalid.push(e.name + " (" + shortDay(d) + ")");
        });
      }
      const r = C.calcEmployee({ seconds, rateCents: e.rateCents, bankCents: e.bankCents });
      r.name = e.name; r.id = e.id; rows.push(r);
    });
    const totals = C.calcTotals(rows);
    const parsed = C.parseRate(S.draft.rateStr), rate4 = parsed && parsed > 0 ? parsed : null;
    // What the team receives in pesos: Base Pay x exchange rate (fees are paid out of the client's payment).
    // Each person is converted and rounded on their own; the total is the sum of those rows.
    totals.basePhpCents = rate4 ? 0 : null;
    rows.forEach((r) => {
      r.basePhpCents = rate4 ? C.toPhp(r.baseCents, rate4) : null;
      if (rate4) totals.basePhpCents += r.basePhpCents;
    });
    return {
      rows, totals, invalid,
      periodErr: periodError(),
      rate4,
      errors: C.validate(rows, totals),
    };
  }

  // A frozen copy used for invoices, exports and history.
  function snapshot(cur, invoiceNo) {
    const ok = !periodError();
    return {
      id: uid(), invoiceNo, createdAt: new Date().toISOString(),
      start: S.draft.start, end: S.draft.end, periodLabel: ok ? periodLabel(S.draft.start, S.draft.end) : "(choose valid dates)",
      invoiceDate: S.draft.invoiceDate, company: S.settings.company, client: S.settings.client,
      rate4: cur.rate4,
      rows: cur.rows.map((r) => ({ name: r.name, seconds: r.seconds, rateCents: r.rateCents, baseCents: r.baseCents, wiseCents: r.wiseCents, bankCents: r.bankCents, clientCents: r.clientCents, basePhpCents: r.basePhpCents })),
      totals: cur.totals,
      // what was typed, so the payroll can be reopened and edited later
      work: { mode: S.draft.mode, hours: JSON.parse(JSON.stringify(S.draft.hours)), totals: { ...S.draft.totals }, rateStr: S.draft.rateStr, rateSource: S.draft.rateSource, ids: cur.rows.map((r) => r.id) },
    };
  }
  const autoInvoiceNo = () => (S.settings.prefix || "INV") + "-" + String(S.settings.nextNo).padStart(4, "0");
  const nextInvoiceNo = () => (S.draft.invoiceNo || "").trim() || autoInvoiceNo();

  /* ================= tabs ================= */
  function showTab(name) {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
    document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + name));
    render(name);
  }
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showTab(t.dataset.tab)));
  const activeTab = () => (document.querySelector(".tab.active") || {}).dataset.tab;

  function render(name) {
    renderPeriodBar();
    const t = name || activeTab();
    if (t === "dashboard") renderDashboard();
    if (t === "employees") renderEmployees();
    if (t === "timesheet") renderTimesheet();
    if (t === "payroll") renderPayroll();
    if (t === "invoice") renderInvoice();
    if (t === "history") renderHistory();
    if (t === "settings") renderSettings();
  }

  /* ================= period bar ================= */
  function renderPeriodBar() {
    const err = periodError();
    $("periodLabel").textContent = err ? "Choose valid dates" : periodLabel(S.draft.start, S.draft.end);
    $("periodDays").textContent = err || dayCount(S.draft.start, S.draft.end) + " day" + (dayCount(S.draft.start, S.draft.end) === 1 ? "" : "s");
    $("periodDays").classList.toggle("warn", !!err);
    $("periodStart").value = S.draft.start;
    $("periodEnd").value = S.draft.end;
    if (document.activeElement !== $("rateInput")) $("rateInput").value = S.draft.rateStr;
    $("rateInput").classList.toggle("invalid", !current().rate4);
    $("rateSource").textContent = S.draft.rateSource || "";
  }
  // Start / end dates. Any length is fine (7 days, 8 days, ...), up to MAX_DAYS.
  $("periodStart").addEventListener("change", (e) => {
    if (!e.target.value) { e.target.value = S.draft.start; return; }
    S.draft.start = e.target.value;
    if (S.draft.end < S.draft.start) { S.draft.end = addDays(S.draft.start, 6); toast("End date moved to " + longDate(S.draft.end) + ". Change it if needed."); }
    save(); render();
  });
  $("periodEnd").addEventListener("change", (e) => {
    if (!e.target.value) { e.target.value = S.draft.end; return; }
    if (e.target.value < S.draft.start) { toast("The end date must be on or after the start date.", true); e.target.value = S.draft.end; return; }
    if (dayCount(S.draft.start, e.target.value) > MAX_DAYS) { toast("The period can be at most " + MAX_DAYS + " days.", true); e.target.value = S.draft.end; return; }
    S.draft.end = e.target.value; save(); render();
  });
  $("rateInput").addEventListener("input", (e) => {
    S.draft.rateStr = e.target.value.trim(); S.draft.rateSource = "Entered manually"; save();
    e.target.classList.toggle("invalid", !current().rate4);
    const t = activeTab(); if (t !== "timesheet" && t !== "employees" && t !== "settings") render();
  });
  $("fetchRate").addEventListener("click", async () => {
    const btn = $("fetchRate"); btn.disabled = true; btn.textContent = "Getting rate...";
    const sources = [
      { url: "https://api.frankfurter.dev/v1/latest?base=USD&symbols=PHP", name: "Frankfurter (ECB)", pick: (j) => [j.rates && j.rates.PHP, j.date] },
      { url: "https://open.er-api.com/v6/latest/USD", name: "ExchangeRate-API", pick: (j) => [j.rates && j.rates.PHP, (j.time_last_update_utc || "").slice(5, 16)] },
    ];
    let done = false;
    for (const s of sources) {
      try {
        const r = await fetch(s.url, { cache: "no-store" });
        if (!r.ok) continue;
        const [rate, date] = s.pick(await r.json());
        if (rate > 0) {
          S.draft.rateStr = C.fmtRate(C.parseRate(rate.toFixed(4)));
          S.draft.rateSource = "Market rate from " + s.name + (date ? " (" + date + ")" : "") + ". Wise may differ slightly.";
          save(); render(); toast("Exchange rate updated: ₱" + S.draft.rateStr); done = true; break;
        }
      } catch (e) {}
    }
    if (!done) toast("Could not get the latest rate. Please type it in manually.", true);
    btn.disabled = false; btn.textContent = "Get latest rate";
  });

  /* ================= dashboard ================= */
  function renderDashboard() {
    const cur = current(), t = cur.totals, r4 = cur.rate4;
    const php = (c) => (r4 ? C.fmtPHP(C.toPhp(c, r4)) : "set exchange rate");
    const card = (cls, label, value, sub) => '<div class="stat ' + cls + '"><div class="label">' + label + '</div><div class="value">' + value + "</div>" + (sub ? '<div class="sub">' + sub + "</div>" : "") + "</div>";
    $("dashCards").innerHTML =
      card("", "Active employees", active().length) +
      card("", "Employees with pay", t.payable) +
      card("", "Total work hours", C.fmtDuration(t.seconds)) +
      card("base", "Total Base Pay", C.fmtUSD(t.baseCents), (t.basePhpCents != null ? C.fmtPHP(t.basePhpCents) : "set exchange rate") + " (you receive after fees)") +
      card("wise", "Total Wise Fees (3%)", C.fmtUSD(t.wiseCents), php(t.wiseCents)) +
      card("bank", "Total Bank Fees", C.fmtUSD(t.bankCents), php(t.bankCents)) +
      card("client", "Total Client Pays", C.fmtUSD(t.clientCents), "Invoice total") +
      card("client", "Client Pays in PHP", php(t.clientCents), r4 ? "at ₱" + C.fmtRate(r4) + " per USD" : "");
    const last = S.history.slice(-5).reverse();
    $("dashHistory").innerHTML = last.length
      ? '<div class="table-wrap"><table class="grid-table"><tr><th>Invoice</th><th>Period</th><th class="num">Client Pays</th></tr>' +
        last.map((h) => "<tr><td>" + esc(h.invoiceNo) + "</td><td>" + esc(h.periodLabel) + '</td><td class="num">' + C.fmtUSD(h.totals.clientCents) + "</td></tr>").join("") + "</table></div>"
      : '<p class="muted">No saved payrolls yet.' + (S.employees.length ? "" : " Start by adding employees in the Employees tab, or import a backup in Settings.") + "</p>";
  }

  /* ================= employees ================= */
  function renderEmployees() {
    const t = $("empTable");
    if (!S.employees.length) { t.innerHTML = ""; $("empEmpty").textContent = "No employees yet. Add them below, or import your backup file in Settings."; }
    else {
      $("empEmpty").textContent = "";
      t.innerHTML = '<tr><th>Name</th><th>Hourly rate (USD)</th><th>Bank fee (USD)</th><th>Status</th><th></th></tr>' +
        S.employees.map((e) =>
          '<tr class="' + (e.active ? "" : "inactive") + '" data-id="' + e.id + '">' +
          '<td><input data-f="name" value="' + esc(e.name) + '"></td>' +
          '<td><input data-f="rate" inputmode="decimal" value="' + (e.rateCents / 100).toFixed(2) + '"></td>' +
          '<td><input data-f="bank" inputmode="decimal" value="' + (e.bankCents / 100).toFixed(2) + '"></td>' +
          '<td><span class="badge ' + (e.active ? "on" : "off") + '">' + (e.active ? "Active" : "Inactive") + "</span></td>" +
          '<td><button class="link-btn" data-act="toggle">' + (e.active ? "Deactivate" : "Activate") + "</button></td></tr>").join("");
    }
    if (!$("newBank").value) $("newBank").value = (S.settings.bankCents / 100).toFixed(2);
  }
  $("empTable").addEventListener("change", (ev) => {
    const inp = ev.target; if (!inp.dataset.f) return;
    const e = S.employees.find((x) => x.id === inp.closest("tr").dataset.id); if (!e) return;
    const f = inp.dataset.f, v = inp.value.trim();
    if (f === "name") {
      renameEmployee(e.id, inp); return;
    } else {
      const c = C.parseMoney(v);
      if (c == null) { toast("Please enter a valid amount, e.g. 4.00", true); inp.value = ((f === "rate" ? e.rateCents : e.bankCents) / 100).toFixed(2); return; }
      if (f === "rate") e.rateCents = c; else e.bankCents = c;
      inp.value = (c / 100).toFixed(2);
    }
    save(); toast("Saved " + e.name + ".");
  });
  $("empTable").addEventListener("click", (ev) => {
    if (ev.target.dataset.act !== "toggle") return;
    const e = S.employees.find((x) => x.id === ev.target.closest("tr").dataset.id);
    if (e.active && !confirm("Deactivate " + e.name + "? They will be hidden from new payrolls. Past payrolls are kept.")) return;
    e.active = !e.active; save(); renderEmployees();
  });
  $("addEmp").addEventListener("click", () => {
    const name = $("newName").value.trim(), rate = C.parseMoney($("newRate").value), bank = C.parseMoney($("newBank").value);
    if (!name) return setMsg("addMsg", "Please enter a name.");
    if (S.employees.some((x) => norm(x.name) === norm(name))) return setMsg("addMsg", "An employee with this name already exists.");
    if (rate == null || rate <= 0) return setMsg("addMsg", "Please enter a valid hourly rate, e.g. 4.00");
    if (bank == null) return setMsg("addMsg", "Please enter a valid bank fee, e.g. 0.61");
    S.employees.push({ id: uid(), name, rateCents: rate, bankCents: bank, active: true });
    save(); $("newName").value = ""; $("newRate").value = "";
    setMsg("addMsg", "Added " + name + ".", true); renderEmployees();
  });

  /* ================= timesheet ================= */
  // Three ways to enter hours: "daily" (hours per day, total is added up), "total" (one total per
  // employee), or "import" (Excel/CSV). Payroll uses whichever of daily/total was chosen last.
  let tsView = S.draft.mode;
  function setView(v) {
    if (v === "total" && S.draft.mode !== "total") {
      // first time switching: copy each employee's daily sum so nothing has to be retyped
      active().forEach((e) => {
        if (S.draft.totals[e.id] == null) { const s = rowSeconds(hoursOf(e.id)); if (s > 0) S.draft.totals[e.id] = C.fmtDuration(s); }
      });
    }
    tsView = v;
    if (v === "daily" || v === "total") S.draft.mode = v;
    save(); renderTimesheet();
  }
  document.querySelectorAll("#tsMode button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));

  function renderTimesheet() {
    document.querySelectorAll("#tsMode button").forEach((b) => b.classList.toggle("active", b.dataset.view === tsView));
    $("tsImport").hidden = tsView !== "import";
    $("tsTableWrap").hidden = tsView === "import";
    $("tsHint").innerHTML = tsView === "daily"
      ? "Type the hours for each day as <strong>HH:MM:SS</strong> (for example 7:45:30). You can also type 8 or 7.5 for plain hours. The total is added up for you."
      : tsView === "total"
        ? "Type each employee's <strong>total hours</strong> for the whole period as HH:MM:SS (for example 45:30:00), or plain hours like 45.5."
        : "Choose an Excel or CSV file. Your daily or total hours are filled in automatically.";
    $("tsUsing").textContent = tsView === "import" ? "" : "Payroll is using: " + (S.draft.mode === "total" ? "the TOTAL hours typed below." : "the DAILY hours below (added up).");
    if (tsView === "import") { $("tsOutside").textContent = ""; return; }
    if (tsView === "total") return renderTotalsTable();
    const t = $("tsTable"), emps = active();
    t.className = "grid-table ts";
    if (!emps.length) { t.innerHTML = '<tr><td class="muted">No active employees. Add them in the Employees tab.</td></tr>'; return; }
    const days = periodDays();
    if (!days.length) { t.innerHTML = '<tr><td class="warn">' + esc(periodError()) + " Pick the start and end dates at the top.</td></tr>"; return; }
    let head = "<tr><th>Employee</th>";
    days.forEach((iso) => {
      const d = fromISO(iso);
      head += "<th>" + DAY_NAMES[d.getDay()] + '<br><span class="muted small">' + MONTHS[d.getMonth()].slice(0, 3) + " " + d.getDate() + "</span></th>";
    });
    head += '<th class="num">Period Total</th></tr>';
    const body = emps.map((e) => {
      const h = hoursOf(e.id);
      return '<tr data-id="' + e.id + '"><td class="name"><input data-f="name" value="' + esc(e.name) + '" aria-label="Employee name"></td>' +
        days.map((d) => { const v = h[d] || "", p = C.parseDuration(v); return '<td><input data-d="' + d + '" value="' + esc(v) + '" placeholder="0:00:00"' + (p.ok ? "" : ' class="invalid" title="' + esc(p.error) + '"') + "></td>"; }).join("") +
        '<td class="num total-cell">' + C.fmtDuration(rowSeconds(h)) + "</td></tr>";
    }).join("");
    const tot = emps.reduce((a, e) => a + rowSeconds(hoursOf(e.id)), 0);
    t.innerHTML = head + body + '<tr class="total"><td>TOTAL</td><td colspan="' + days.length + '"></td><td class="num" id="tsGrand">' + C.fmtDuration(tot) + "</td></tr>";
    const outside = emps.reduce((a, e) => a + Object.keys(hoursOf(e.id)).filter((d) => h_has(hoursOf(e.id)[d]) && days.indexOf(d) < 0).length, 0);
    $("tsOutside").textContent = outside ? outside + " hour entr" + (outside === 1 ? "y is" : "ies are") + " saved for dates outside this period and are NOT counted. Change the dates to include them." : "";
  }
  const h_has = (v) => String(v || "").trim() !== "";

  // "Total hours" view: one box per employee.
  function renderTotalsTable() {
    const t = $("tsTable"), emps = active();
    $("tsOutside").textContent = "";
    if (!emps.length) { t.innerHTML = '<tr><td class="muted">No active employees. Add them in the Employees tab.</td></tr>'; return; }
    const secs = (id) => { const p = C.parseDuration(S.draft.totals[id]); return p.ok ? p.seconds : 0; };
    t.className = "grid-table ts totals";
    t.innerHTML = '<tr><th>Employee</th><th>Total hours (HH:MM:SS)</th></tr>' +
      emps.map((e) => {
        const v = S.draft.totals[e.id] || "", p = C.parseDuration(v);
        return '<tr data-id="' + e.id + '"><td class="name"><input data-f="name" value="' + esc(e.name) + '" aria-label="Employee name"></td>' +
          '<td><input data-t="1" value="' + esc(v) + '" placeholder="0:00:00" inputmode="text"' + (p.ok ? "" : ' class="invalid" title="' + esc(p.error) + '"') + "></td></tr>";
      }).join("") +
      '<tr class="total"><td>TOTAL</td><td class="num" style="text-align:left" id="tsGrand">' + C.fmtDuration(emps.reduce((a, e) => a + secs(e.id), 0)) + "</td></tr>";
  }
  function rowSeconds(h) {
    return periodDays().reduce((a, d) => { const p = C.parseDuration(h[d]); return a + (p.ok ? p.seconds : 0); }, 0);
  }
  $("tsTable").addEventListener("input", (ev) => {
    const inp = ev.target;
    if (inp.dataset.t != null) {                       // "Total hours" box
      const id = inp.closest("tr").dataset.id, v = inp.value.trim(), p = C.parseDuration(v);
      if (v) S.draft.totals[id] = v; else delete S.draft.totals[id];
      inp.classList.toggle("invalid", !p.ok); inp.title = p.ok ? "" : p.error;
      $("tsGrand").textContent = C.fmtDuration(active().reduce((a, e) => { const q = C.parseDuration(S.draft.totals[e.id]); return a + (q.ok ? q.seconds : 0); }, 0));
      save(); return;
    }
    if (inp.dataset.d == null) return;
    const tr = inp.closest("tr"), h = hoursOf(tr.dataset.id);
    if (inp.value.trim()) h[inp.dataset.d] = inp.value.trim(); else delete h[inp.dataset.d];
    const p = C.parseDuration(inp.value);
    inp.classList.toggle("invalid", !p.ok); inp.title = p.ok ? "" : p.error;
    tr.querySelector(".total-cell").textContent = C.fmtDuration(rowSeconds(h));
    $("tsGrand").textContent = C.fmtDuration(active().reduce((a, e) => a + rowSeconds(hoursOf(e.id)), 0));
    save();
  });
  $("tsTable").addEventListener("change", (ev) => {
    const inp = ev.target;
    if (inp.dataset.f === "name") { renameEmployee(inp.closest("tr").dataset.id, inp); return; }
    if (inp.dataset.t != null) {                       // tidy a total into HH:MM:SS
      const p = C.parseDuration(inp.value);
      if (p.ok && inp.value.trim()) { inp.value = C.fmtDuration(p.seconds); S.draft.totals[inp.closest("tr").dataset.id] = inp.value; save(); }
      return;
    }
    // tidy a valid entry into HH:MM:SS when leaving the box
    if (inp.dataset.d == null || !inp.value.trim()) return;
    const p = C.parseDuration(inp.value);
    if (p.ok) { inp.value = C.fmtDuration(p.seconds); hoursOf(inp.closest("tr").dataset.id)[inp.dataset.d] = inp.value; save(); }
  });
  $("clearHours").addEventListener("click", () => {
    if (!confirm("Clear ALL hours (daily and total) for this period? Saved payrolls in History are not affected.")) return;
    S.draft.hours = {}; S.draft.totals = {}; save(); renderTimesheet(); $("importReport").innerHTML = ""; $("goTs").hidden = true; toast("Hours cleared.");
  });

  /* ---------- import Excel / CSV ---------- */
  $("importFile").addEventListener("change", async (ev) => {
    const file = ev.target.files[0]; ev.target.value = "";
    if (!file) return;
    if (!window.XLSX) return toast("Excel tool did not load. Refresh and try again.", true);
    try {
      let wb;
      if (/\.csv$/i.test(file.name)) wb = XLSX.read(await file.text(), { type: "string", raw: true });
      else wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      importSheet(wb.Sheets[wb.SheetNames[0]]);
    } catch (e) { toast("Could not read that file: " + e.message, true); }
  });

  function cellSeconds(cell) {
    if (!cell || cell.v == null || cell.v === "") return { ok: true, seconds: 0 };
    if (cell.t === "n") {
      const fmt = String(cell.z || "");
      if (/[hs]|:/i.test(fmt) || (cell.v > 0 && cell.v < 1)) return { ok: true, seconds: Math.round(cell.v * 86400) }; // Excel time = fraction of a day
      return C.parseDuration(String(cell.v)); // plain number = hours
    }
    if (cell.t === "d") { const d = cell.v; return { ok: true, seconds: d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() }; }
    return C.parseDuration(String(cell.w != null ? cell.w : cell.v));
  }

  function importSheet(ws) {
    if (!ws || !ws["!ref"]) return toast("The file looks empty.", true);
    const range = XLSX.utils.decode_range(ws["!ref"]);
    const get = (r, c) => ws[XLSX.utils.encode_cell({ r, c })];
    const text = (r, c) => { const x = get(r, c); return x ? String(x.w != null ? x.w : x.v).trim() : ""; };

    // find header row with an "Employee"/"Name" column
    let hr = -1, nameCol = -1;
    for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + 15) && hr < 0; r++)
      for (let c = range.s.c; c <= range.e.c; c++) if (/employee|name/i.test(text(r, c))) { hr = r; nameCol = c; break; }
    if (hr < 0) return toast('No "Employee" column found in the file.', true);

    // Map each column to a date in the chosen period. Date headers (12/14/2026, Dec 14) are exact;
    // weekday headers (Monday...) use the FIRST matching day of the period.
    const days = periodDays();
    if (!days.length) return toast("Choose valid start and end dates first.", true);
    const dayCols = {}, skipped = []; let totalCol = -1;
    const WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
    for (let c = range.s.c; c <= range.e.c; c++) {
      if (c === nameCol) continue;
      const label = text(hr, c), low = label.toLowerCase();
      if (!label) continue;
      if (/total/.test(low)) { totalCol = c; continue; }
      let iso = headerDate(get(hr, c), days);
      if (!iso) {
        const di = WD.findIndex((d) => low.startsWith(d));
        if (di >= 0) iso = days.find((d) => fromISO(d).getDay() === di && dayCols[d] == null) || null;
        if (di >= 0 && !iso) { skipped.push(label + " (no free " + DAY_NAMES[di] + " in the period)"); continue; }
      } else if (days.indexOf(iso) < 0) { skipped.push(label + " (outside the selected dates)"); continue; }
      if (iso) { if (dayCols[iso] != null) skipped.push(label + " (duplicate date)"); else dayCols[iso] = c; }
    }
    const useDays = Object.keys(dayCols).length > 0;
    if (!useDays && totalCol < 0) return toast("No day columns (dates or Monday...Sunday) or Total column found.", true);

    const found = [], unknown = [], inactive = [], dupes = [], badCells = [], seen = new Set();
    for (let r = hr + 1; r <= range.e.r; r++) {
      const name = text(r, nameCol);
      if (!name || /^total$/i.test(name)) continue;
      const emp = S.employees.find((e) => norm(e.name) === norm(name));
      if (!emp) { unknown.push(name); continue; }
      if (!emp.active) { inactive.push(emp.name); continue; }
      if (seen.has(emp.id)) { dupes.push(emp.name); continue; }
      seen.add(emp.id);
      const hours = {}; let totalStr = null;
      if (useDays) {
        Object.keys(dayCols).forEach((iso) => {
          const p = cellSeconds(get(r, dayCols[iso]));
          if (!p.ok) { badCells.push(emp.name + " " + shortDay(iso)); return; }
          if (p.seconds) hours[iso] = C.fmtDuration(p.seconds);
        });
      } else {
        const p = cellSeconds(get(r, totalCol));
        if (!p.ok) badCells.push(emp.name + " total"); else totalStr = C.fmtDuration(p.seconds);
      }
      found.push({ emp, hours, totalStr });
    }
    if (!found.length) {
      $("importReport").innerHTML = '<p class="warn">No matching employees found.</p>' + listHtml("Unknown names (not imported)", unknown);
      return;
    }
    if (!confirm("Import " + (useDays ? "daily" : "total") + " hours for " + found.length + " employee(s)? This replaces their current " + (useDays ? "daily" : "total") + " hours for this period.")) return;
    if (useDays) { found.forEach((f) => (S.draft.hours[f.emp.id] = f.hours)); S.draft.mode = "daily"; }
    else { found.forEach((f) => { if (f.totalStr != null) S.draft.totals[f.emp.id] = f.totalStr; }); S.draft.mode = "total"; }
    save(); renderTimesheet();
    $("goTs").hidden = false; $("goTs").textContent = useDays ? "Open the daily timesheet" : "Open the total hours";
    $("importReport").innerHTML = "<p><strong>Imported " + found.length + " employee(s).</strong>" +
      (useDays ? " Payroll is now using the daily hours." : " The file only had totals, so they went into Total hours. Payroll is now using the total hours.") + "</p>" +
      listHtml("Unknown names, NOT imported. Add them in Employees first, or check the spelling", unknown) +
      listHtml("Inactive employees, NOT imported", inactive) +
      listHtml("Duplicate rows, only the first was used", dupes) +
      listHtml("Columns skipped", skipped) +
      listHtml("Unreadable time values (left blank)", badCells);
    toast("Imported " + found.length + " employee(s).");
  }
  $("goTs").addEventListener("click", () => setView(S.draft.mode));
  const listHtml = (title, arr) => arr.length ? '<p class="warn">' + esc(title) + ": " + arr.map(esc).join(", ") + "</p>" : "";

  // Read a column header as a date. Returns YYYY-MM-DD or null.
  function headerDate(cell, days) {
    if (!cell) return null;
    const yrs = [S.draft.start.slice(0, 4), S.draft.end.slice(0, 4)];
    const mk = (y, m, d) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? y + "-" + pad(m) + "-" + pad(d) : null);
    if (cell.t === "d" && cell.v instanceof Date) return toISO(cell.v);
    if (cell.t === "n" && window.XLSX && XLSX.SSF && cell.z && XLSX.SSF.is_date(cell.z)) {
      const o = XLSX.SSF.parse_date_code(cell.v); return o ? mk(o.y, o.m, o.d) : null;
    }
    const s = String(cell.w != null ? cell.w : cell.v).trim();
    let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return mk(+m[1], +m[2], +m[3]);
    m = s.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);       // month/day[/year]
    if (m) {
      const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null;
      for (const yy of y ? [y] : yrs) { const iso = mk(+yy, +m[1], +m[2]); if (iso && (!days || days.indexOf(iso) >= 0)) return iso; }
      return mk(y || +yrs[0], +m[1], +m[2]);
    }
    m = s.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:\D+(\d{4}))?/);  // Dec 14 / December 14, 2026
    if (m) {
      const mi = MONTHS.findIndex((n) => n.toLowerCase().startsWith(m[1].toLowerCase().slice(0, 3)));
      if (mi >= 0) {
        const y = m[3] ? +m[3] : null;
        for (const yy of y ? [y] : yrs) { const iso = mk(+yy, mi + 1, +m[2]); if (iso && (!days || days.indexOf(iso) >= 0)) return iso; }
        return mk(y || +yrs[0], mi + 1, +m[2]);
      }
    }
    return null;
  }

  // Shared by the Employees tab and the Timesheet name boxes.
  function renameEmployee(id, inp) {
    const e = S.employees.find((x) => x.id === id); if (!e) return;
    const v = inp.value.trim();
    if (!v) { toast("Name cannot be empty.", true); inp.value = e.name; return; }
    if (S.employees.some((x) => x !== e && norm(x.name) === norm(v))) { toast("Another employee already has that name.", true); inp.value = e.name; return; }
    e.name = v; save(); toast("Saved " + e.name + ".");
  }

  /* ================= payroll table ================= */
  const phpText = (c) => (c == null ? "—" : C.fmtPHP(c));
  function payTableHtml(rows, totals) {
    return "<tr><th>Employee</th><th class=\"num\">Base Pay</th><th class=\"num\">Rate</th><th class=\"num\">3% Wise Fee</th><th class=\"num\">Bank Fee</th><th class=\"num c-client\">Client Pays</th><th class=\"num\">Work Hours</th><th class=\"num c-php\" title=\"Base Pay x exchange rate\">Base Pay in PHP</th></tr>" +
      rows.map((r) => "<tr><td>" + esc(r.name) + '</td><td class="num c-base">' + C.fmtUSD(r.baseCents) + '</td><td class="num">' + C.fmtUSD(r.rateCents) +
        '</td><td class="num c-wise">' + C.fmtUSD(r.wiseCents) + '</td><td class="num c-bank">' + C.fmtUSD(r.bankCents) + '</td><td class="num c-client">' + C.fmtUSD(r.clientCents) +
        '</td><td class="num">' + C.fmtDuration(r.seconds) + '</td><td class="num c-php">' + phpText(r.basePhpCents) + "</td></tr>").join("") +
      '<tr class="total"><td>TOTAL</td><td class="num">' + C.fmtUSD(totals.baseCents) + '</td><td></td><td class="num">' + C.fmtUSD(totals.wiseCents) +
      '</td><td class="num">' + C.fmtUSD(totals.bankCents) + '</td><td class="num c-client">' + C.fmtUSD(totals.clientCents) + '</td><td class="num">' + C.fmtDuration(totals.seconds) +
      '</td><td class="num c-php">' + phpText(totals.basePhpCents) + "</td></tr>";
  }
  function renderPayroll(showCheck) {
    const cur = current();
    $("payTable").innerHTML = cur.rows.length ? payTableHtml(cur.rows, cur.totals) : '<tr><td class="muted">No active employees.</td></tr>';
    const problems = problemList(cur);
    if (problems.length) setMsg("checkMsg", problems.join(" • "));
    else setMsg("checkMsg", showCheck ? "Calculated. All checks passed: fees added on top, totals match the rows." : "", true);
  }
  function problemList(cur) {
    const p = [];
    if (cur.periodErr) p.push(cur.periodErr);
    if (cur.invalid.length) p.push("Fix these time entries in the Timesheet: " + cur.invalid.join(", "));
    if (!cur.rate4) p.push("Enter a valid exchange rate at the top.");
    return p.concat(cur.errors);
  }
  $("calcBtn").addEventListener("click", () => { renderPayroll(true); toast("Calculated."); });

  /* ================= invoice ================= */
  function invoiceHtml(s) {
    const r4 = s.rate4, php = (c) => (r4 ? C.fmtPHP(C.toPhp(c, r4)) : "—"), t = s.totals;
    const th = "padding:7px 8px;border-bottom:2px solid #1c2433;text-align:right;font-size:9.5pt;";
    const td = "padding:6px 8px;border-bottom:1px solid #dfe4ee;text-align:right;font-size:10pt;white-space:nowrap;";
    const L = "text-align:left;";
    const rows = s.rows.map((r) =>
      "<tr><td style=\"" + td + L + "\">" + esc(r.name) + "</td><td style=\"" + td + "\">" + C.fmtUSD(r.rateCents) +
      "</td><td style=\"" + td + "\">" + C.fmtDuration(r.seconds) + "</td><td style=\"" + td + "color:#047857;font-weight:600;\">" + C.fmtUSD(r.clientCents) + "</td></tr>").join("");
    const tot = "padding:8px;border-top:2px solid #1c2433;text-align:right;font-weight:700;font-size:10pt;white-space:nowrap;background:#f7f9fc;";
    const sumRow = (label, c, style) => "<tr><td style=\"padding:7px 10px;border-bottom:1px solid #dfe4ee;" + (style || "") + "\">" + label +
      "</td><td style=\"padding:7px 10px;border-bottom:1px solid #dfe4ee;text-align:right;" + (style || "") + "\">" + C.fmtUSD(c) +
      "</td><td style=\"padding:7px 10px;border-bottom:1px solid #dfe4ee;text-align:right;" + (style || "") + "\">" + php(c) + "</td></tr>";
    return '<div style="font-family:Segoe UI,Arial,sans-serif;color:#1c2433;padding:18px 14px;max-width:760px;margin:0 auto;">' +
      '<table style="width:100%;border-collapse:collapse;margin-bottom:14px;"><tr>' +
      '<td style="vertical-align:top;"><div style="font-size:18pt;font-weight:700;color:#2457c5;">' + esc(s.company || "Your Company Name") + "</div>" +
      (s.client ? '<div style="margin-top:6px;font-size:10pt;"><strong>Bill to:</strong> ' + esc(s.client) + "</div>" : "") + "</td>" +
      '<td style="vertical-align:top;text-align:right;font-size:10pt;line-height:1.6;"><div style="font-size:16pt;font-weight:700;letter-spacing:.05em;">INVOICE</div>' +
      "<div><strong>Invoice No:</strong> " + esc(s.invoiceNo) + "</div><div><strong>Invoice date:</strong> " + esc(s.invoiceDate ? longDate(s.invoiceDate) : "") +
      "</div><div><strong>Work period:</strong> " + esc(s.periodLabel) + "</div></td></tr></table>" +
      '<div style="font-weight:700;margin:6px 0;">Employee payroll breakdown</div>' +
      '<table style="width:100%;border-collapse:collapse;"><tr><th style="' + th + L + '">Employee</th><th style="' + th + '">Rate</th><th style="' + th + '">Work Hours</th><th style="' + th + 'color:#047857;">Client Pays</th></tr>' + rows +
      '<tr><td style="' + tot + L + '">TOTAL</td><td style="' + tot + '"></td><td style="' + tot + '">' + C.fmtDuration(t.seconds) +
      '</td><td style="' + tot + 'color:#047857;">' + C.fmtUSD(t.clientCents) + "</td></tr></table>" +
      '<div style="font-weight:700;margin:18px 0 6px;">Summary</div>' +
      '<table style="width:100%;max-width:520px;border-collapse:collapse;font-size:10.5pt;"><tr><th style="padding:7px 10px;text-align:left;border-bottom:2px solid #1c2433;">Description</th><th style="padding:7px 10px;text-align:right;border-bottom:2px solid #1c2433;">USD</th><th style="padding:7px 10px;text-align:right;border-bottom:2px solid #1c2433;">PHP</th></tr>' +
      sumRow("<strong>Total Client Pays</strong>", t.clientCents, "background:#e8f7f0;color:#047857;font-weight:700;font-size:12pt;") +
      "</table>" +
      '<p style="font-size:9.5pt;margin-top:12px;"><strong>Exchange rate used:</strong> 1 USD = ₱' + (r4 ? C.fmtRate(r4) : "—") + "</p>" +
      '<p style="font-size:9pt;color:#5c6880;margin:4px 0;">PHP conversion is based on the administrator\'s selected exchange rate. Actual Wise conversion rates and received amounts may vary.</p></div>';
  }
  function drawInvoice() {
    const custom = (S.draft.invoiceNo || "").trim();
    $("invoicePreview").innerHTML = invoiceHtml(snapshot(current(), custom || autoInvoiceNo() + " (assigned when saved)"));
  }
  function renderInvoice() {
    $("invoiceDate").value = S.draft.invoiceDate;
    $("iCompany").value = S.settings.company; $("iClient").value = S.settings.client;
    $("iNo").value = S.draft.invoiceNo || ""; $("iNo").placeholder = autoInvoiceNo() + " (automatic)";
    drawInvoice();
  }
  // Editable invoice details (company and bill-to are shared with the Settings tab)
  $("iCompany").addEventListener("input", (e) => { S.settings.company = e.target.value; save(); drawInvoice(); });
  $("iClient").addEventListener("input", (e) => { S.settings.client = e.target.value; save(); drawInvoice(); });
  $("iNo").addEventListener("input", (e) => { S.draft.invoiceNo = e.target.value; save(); drawInvoice(); });
  $("invoiceDate").addEventListener("change", (e) => { S.draft.invoiceDate = e.target.value || toISO(new Date()); save(); drawInvoice(); });

  /* ================= save payroll ================= */
  function savePayroll() {
    const cur = current();
    const problems = problemList(cur);
    if (problems.length) { alert("Cannot save yet:\n\n" + problems.join("\n")); return; }
    if (!cur.rows.length) { alert("There are no active employees."); return; }
    if (cur.totals.seconds === 0 && !confirm("All hours are zero. Save anyway?")) return;
    // Editing a saved payroll: update that record in place.
    const idx = S.draft.editingId ? S.history.findIndex((h) => h.id === S.draft.editingId) : -1;
    if (idx >= 0) {
      const old = S.history[idx];
      if (confirm("Update saved invoice " + old.invoiceNo + " with these changes?\n\nOK = update it\nCancel = choose something else")) {
        const upd = snapshot(cur, old.invoiceNo);
        upd.id = old.id; upd.createdAt = old.createdAt; upd.updatedAt = new Date().toISOString();
        S.history[idx] = upd; S.draft.editingId = "";
        save(); render(); toast("Updated " + old.invoiceNo + ".");
        return;
      }
      if (!confirm("Save as a NEW separate record instead? (" + old.invoiceNo + " stays as it was.)")) return;
      S.draft.editingId = ""; S.draft.invoiceNo = "";
    }
    const same = S.history.filter((h) => h.start === S.draft.start && h.end === S.draft.end);
    if (same.length && !confirm("This period was already saved as " + same.map((h) => h.invoiceNo).join(", ") + ".\n\nSave a NEW separate record? (The old one is kept.)")) return;
    const customNo = (S.draft.invoiceNo || "").trim(), invNo = nextInvoiceNo();
    if (S.history.some((h) => h.invoiceNo === invNo) && !confirm("Invoice number " + invNo + " is already used by a saved payroll. Use it anyway?")) return;
    const snap = snapshot(cur, invNo);
    S.history.push(snap);
    if (!customNo) S.settings.nextNo++;       // automatic numbers count up; typed numbers do not
    save();
    toast("Saved payroll " + snap.invoiceNo + ".");
    render();
    const len = dayCount(S.draft.start, S.draft.end);
    if (confirm("Saved as " + snap.invoiceNo + ".\n\nStart the next period now? (Hours are cleared. The new dates follow on right after " + longDate(S.draft.end) + ", with the same length of " + len + " day" + (len === 1 ? "" : "s") + ". You can change them.)")) {
      S.draft.start = addDays(S.draft.end, 1); S.draft.end = addDays(S.draft.start, len - 1);
      S.draft.hours = {}; S.draft.totals = {}; S.draft.invoiceDate = toISO(new Date()); S.draft.invoiceNo = ""; S.draft.editingId = ""; save(); render();
    }
  }
  document.querySelectorAll(".js-save").forEach((b) => b.addEventListener("click", savePayroll));

  /* ================= exports ================= */
  const fileBase = (s) => "Payroll_" + s.start + "_to_" + s.end;
  function sheetRows(s) {
    const r4 = s.rate4, n = C.centsToNumber, phpN = (c) => (r4 ? C.toPhp(c, r4) / 100 : "");
    // Base Pay in PHP: saved value if present (older saved payrolls: convert now)
    const basePhp = (r) => (r.basePhpCents != null ? r.basePhpCents / 100 : phpN(r.baseCents));
    const out = [
      [s.company || "Payroll"], ["Invoice No", s.invoiceNo], ["Work period", s.periodLabel], ["Invoice date", s.invoiceDate ? longDate(s.invoiceDate) : ""],
      ["Exchange rate (1 USD = PHP)", r4 ? r4 / 10000 : ""], [],
      ["Employee", "Base Pay (USD)", "Rate (USD/hr)", "3% Wise Fee (USD)", "Bank Fee (USD)", "Client Pays (USD)", "Work Hours", "Base Pay in PHP"],
    ];
    s.rows.forEach((r) => out.push([r.name, n(r.baseCents), n(r.rateCents), n(r.wiseCents), n(r.bankCents), n(r.clientCents), C.fmtDuration(r.seconds), basePhp(r)]));
    const t = s.totals;
    out.push(["TOTAL", n(t.baseCents), "", n(t.wiseCents), n(t.bankCents), n(t.clientCents), C.fmtDuration(t.seconds), basePhp({ basePhpCents: t.basePhpCents, baseCents: t.baseCents })]);
    out.push([], ["Description", "USD", "PHP"],
      ["Total Base Pay (employees receive)", n(t.baseCents), basePhp({ basePhpCents: t.basePhpCents, baseCents: t.baseCents })],
      ["Total Wise Fees", n(t.wiseCents), phpN(t.wiseCents)],
      ["Total Bank Fees", n(t.bankCents), phpN(t.bankCents)],
      ["Total Client Pays", n(t.clientCents), phpN(t.clientCents)]);
    return out;
  }
  function exportXlsx(s) {
    if (!window.XLSX) return toast("Excel tool did not load. Refresh and try again.", true);
    const aoa = sheetRows(s), ws = XLSX.utils.aoa_to_sheet(aoa);
    const range = XLSX.utils.decode_range(ws["!ref"]);
    for (let r = 6; r <= range.e.r; r++) for (const c of [1, 2, 3, 4, 5, 7]) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })]; if (cell && cell.t === "n") cell.z = "#,##0.00";
    }
    ws["!cols"] = [{ wch: 34 }, { wch: 16 }, { wch: 14 }, { wch: 18 }, { wch: 15 }, { wch: 18 }, { wch: 12 }, { wch: 18 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Payroll");
    XLSX.writeFile(wb, fileBase(s) + ".xlsx"); toast("Excel file downloaded.");
  }
  function exportCsv(s) {
    const q = (v) => { if (typeof v === "number") return v.toFixed(v === Math.round(v * 100) / 100 ? 2 : 4); const t = String(v == null ? "" : v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const csv = "﻿" + sheetRows(s).map((row) => row.map(q).join(",")).join("\r\n");
    download(new Blob([csv], { type: "text/csv;charset=utf-8" }), fileBase(s) + ".csv"); toast("CSV file downloaded.");
  }
  function download(blob, name) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function exportPdf(s) {
    if (!window.html2pdf) return toast("PDF tool did not load. Use Print and choose Save as PDF.", true);
    const pa = $("printArea"); pa.innerHTML = invoiceHtml(s);
    try {
      await html2pdf().set({ margin: [10, 8, 10, 8], filename: "Invoice_" + s.invoiceNo.replace(/[^\w-]+/g, "_") + ".pdf",
        image: { type: "jpeg", quality: 0.98 }, html2canvas: { scale: 2, scrollX: 0, scrollY: 0 },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }, pagebreak: { mode: ["css", "legacy"], avoid: "tr" } }).from(pa.firstChild).save();
      toast("PDF downloaded.");
    } catch (e) { toast("PDF failed. Use Print and choose Save as PDF.", true); }
  }
  function printInvoice(s) { $("printArea").innerHTML = invoiceHtml(s); window.print(); }

  const draftSnap = () => snapshot(current(), nextInvoiceNo() + " (draft)");
  function guard() {
    const p = problemList(current());
    if (p.length) { toast(p[0], true); return false; }
    return true;
  }
  document.querySelectorAll(".js-xlsx").forEach((b) => b.addEventListener("click", () => guard() && exportXlsx(draftSnap())));
  document.querySelectorAll(".js-csv").forEach((b) => b.addEventListener("click", () => guard() && exportCsv(draftSnap())));
  document.querySelectorAll(".js-pdf").forEach((b) => b.addEventListener("click", () => guard() && exportPdf(draftSnap())));
  document.querySelectorAll(".js-print").forEach((b) => b.addEventListener("click", () => guard() && printInvoice(draftSnap())));

  /* ================= history ================= */
  let viewing = null;
  function renderHistory() {
    const t = $("histTable");
    if (!S.history.length) { t.innerHTML = '<tr><td class="muted">No saved payrolls yet. Use "Save Payroll" in the Payroll Calculator or Invoice Summary.</td></tr>'; return; }
    t.innerHTML = '<tr><th>Invoice</th><th>Work period</th><th>Saved on</th><th class="num">Employees paid</th><th class="num">Total hours</th><th class="num">Client Pays (USD)</th><th class="num">Client Pays (PHP)</th><th class="num">Rate</th><th></th></tr>' +
      S.history.slice().reverse().map((h) =>
        '<tr data-id="' + h.id + '"><td>' + esc(h.invoiceNo) + "</td><td>" + esc(h.periodLabel) + "</td><td>" + esc(new Date(h.createdAt).toLocaleString()) +
        '</td><td class="num">' + h.totals.payable + '</td><td class="num">' + C.fmtDuration(h.totals.seconds) + '</td><td class="num">' + C.fmtUSD(h.totals.clientCents) +
        '</td><td class="num">' + (h.rate4 ? C.fmtPHP(C.toPhp(h.totals.clientCents, h.rate4)) : "") + '</td><td class="num">₱' + (h.rate4 ? C.fmtRate(h.rate4) : "") +
        '</td><td><button class="link-btn" data-act="view">View</button><button class="link-btn" data-act="open">Open again</button><button class="link-btn del" data-act="del">Delete</button></td></tr>').join("");
  }
  $("histTable").addEventListener("click", (ev) => {
    const act = ev.target.dataset.act; if (!act) return;
    const h = S.history.find((x) => x.id === ev.target.closest("tr").dataset.id); if (!h) return;
    if (act === "view") {
      viewing = h; $("histViewTitle").textContent = "Saved invoice " + h.invoiceNo;
      $("histView").innerHTML = invoiceHtml(h); $("histViewCard").hidden = false;
      $("histViewCard").scrollIntoView({ behavior: "smooth" });
    } else if (act === "open") {
      openSaved(h);
    } else if (act === "del") {
      if (!confirm("Permanently delete payroll " + h.invoiceNo + " (" + h.periodLabel + ")? This cannot be undone.")) return;
      S.history = S.history.filter((x) => x !== h); save();
      if (viewing === h) { viewing = null; $("histViewCard").hidden = true; }
      renderHistory(); toast("Deleted " + h.invoiceNo + ".");
    }
  });
  // Load a saved payroll back into the Timesheet / Payroll Calculator so it can be edited.
  function openSaved(h) {
    const hasWork = Object.keys(S.draft.hours).some((k) => Object.keys(S.draft.hours[k] || {}).length) || Object.keys(S.draft.totals).length;
    if (hasWork && S.draft.editingId !== h.id && !confirm("This replaces the hours currently on the Timesheet with those from " + h.invoiceNo + ".\n\nTip: Save Payroll first if you want to keep them. Continue?")) return;
    S.draft.start = h.start; S.draft.end = h.end; S.draft.invoiceDate = h.invoiceDate || S.draft.invoiceDate;
    S.draft.invoiceNo = h.invoiceNo; S.draft.editingId = h.id;
    if (h.work) {
      S.draft.mode = h.work.mode; S.draft.hours = JSON.parse(JSON.stringify(h.work.hours)); S.draft.totals = { ...h.work.totals };
      S.draft.rateStr = h.work.rateStr; S.draft.rateSource = h.work.rateSource || "";
    } else {                                   // older record: restore each person's total hours by name
      S.draft.mode = "total"; S.draft.hours = {}; S.draft.totals = {};
      h.rows.forEach((r) => { const e = S.employees.find((x) => norm(x.name) === norm(r.name)); if (e) S.draft.totals[e.id] = C.fmtDuration(r.seconds); });
      if (h.rate4) S.draft.rateStr = C.fmtRate(h.rate4);
    }
    tsView = S.draft.mode;
    save(); showTab("timesheet");
    toast("Editing " + h.invoiceNo + ". Make your changes, then click Save Payroll to update it.");
  }
  $("hEdit").addEventListener("click", () => viewing && openSaved(viewing));
  $("hPdf").addEventListener("click", () => viewing && exportPdf(viewing));
  $("hPrint").addEventListener("click", () => viewing && printInvoice(viewing));
  $("hXlsx").addEventListener("click", () => viewing && exportXlsx(viewing));
  $("hCsv").addEventListener("click", () => viewing && exportCsv(viewing));
  $("hClose").addEventListener("click", () => { viewing = null; $("histViewCard").hidden = true; });

  /* ================= settings & backup ================= */
  function renderSettings() {
    const s = S.settings;
    $("sCompany").value = s.company; $("sClient").value = s.client; $("sPrefix").value = s.prefix; $("sNextNo").value = s.nextNo;
    $("sWeekStart").value = String(s.weekStart); $("sBank").value = (s.bankCents / 100).toFixed(2); $("sRate").value = C.fmtRate(s.rate4);
  }
  $("saveSettings").addEventListener("click", () => {
    const bank = C.parseMoney($("sBank").value), rate = C.parseRate($("sRate").value), no = parseInt($("sNextNo").value, 10);
    if (bank == null) return setMsg("settingsMsg", "Default bank fee is not a valid amount.");
    if (!rate) return setMsg("settingsMsg", "Default exchange rate is not valid.");
    if (!(no >= 1)) return setMsg("settingsMsg", "Next invoice number must be 1 or more.");
    if (S.history.some((h) => h.invoiceNo === ($("sPrefix").value.trim() || "INV") + "-" + String(no).padStart(4, "0")) &&
        !confirm("That invoice number was already used. Use it anyway?")) return;
    const ws = parseInt($("sWeekStart").value, 10);
    const weekChanged = ws !== S.settings.weekStart;
    Object.assign(S.settings, { company: $("sCompany").value.trim(), client: $("sClient").value.trim(), prefix: $("sPrefix").value.trim() || "INV", nextNo: no, weekStart: ws, bankCents: bank, rate4: rate });
    if (weekChanged && confirm("Move the current dates to the week starting on " + DAY_NAMES[ws] + "? (Your typed hours stay saved.)")) { S.draft.start = defaultStart(); S.draft.end = addDays(S.draft.start, 6); }
    save(); setMsg("settingsMsg", "Settings saved.", true); renderPeriodBar();
  });
  $("exportBackup").addEventListener("click", () => {
    download(new Blob([JSON.stringify({ app: "payroll-calculator", version: 1, exportedAt: new Date().toISOString(), data: S }, null, 2)], { type: "application/json" }),
      "payroll-backup-" + toISO(new Date()) + ".json");
    toast("Backup downloaded. Keep it somewhere safe.");
  });
  $("importBackup").addEventListener("change", async (ev) => {
    const f = ev.target.files[0]; ev.target.value = ""; if (!f) return;
    try {
      const j = JSON.parse(await f.text()), d = j.data || j;
      if (!Array.isArray(d.employees)) throw new Error("This is not a payroll backup file.");
      if (!confirm("Replace ALL data in this browser with the backup (" + d.employees.length + " employees, " + (d.history || []).length + " saved payrolls)?")) return;
      S = normalize(d); tsView = S.draft.mode;
      if (!S.draft.start) S.draft.start = defaultStart();
      if (!S.draft.end) S.draft.end = addDays(S.draft.start, 6);
      if (!S.draft.invoiceDate) S.draft.invoiceDate = toISO(new Date());
      save(); render(); toast("Backup imported.");
    } catch (e) { toast("Import failed: " + e.message, true); }
  });
  $("resetAll").addEventListener("click", () => {
    if (!confirm("Delete ALL employees, hours and payroll history in this browser?")) return;
    if (!confirm("Are you sure? Download a backup first if you might need it. This cannot be undone.")) return;
    S = defaults(); tsView = "daily"; S.draft.start = defaultStart(); S.draft.end = addDays(S.draft.start, 6); S.draft.invoiceDate = toISO(new Date()); save(); render(); toast("All data deleted.");
  });

  render("dashboard");
})();
