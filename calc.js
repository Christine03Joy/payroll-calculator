/*
 * Payroll calculation engine (no UI code here, so it can be tested on its own).
 * All money is handled as WHOLE CENTS (integers) and time as WHOLE SECONDS,
 * so there are no floating-point rounding errors.
 *
 * Business rules:
 *   Base Pay    = (seconds / 3600) x hourly rate, rounded to cents (half up)
 *   Wise Fee    = 3% of the ROUNDED Base Pay only, rounded to cents (half up)
 *   Bank Fee    = employee's bank fee, only if Base Pay > 0
 *   Client Pays = Base Pay + Wise Fee + Bank Fee   (employee always gets full Base Pay)
 *   Totals      = sums of the individually rounded employee amounts
 *   PHP         = displayed USD amount x exchange rate, rounded to centavos
 */
(function (root) {
  "use strict";

  const WISE_PERCENT = 3;

  // Integer division rounded half up (for non-negative integers).
  function divRound(n, d) {
    return Math.floor((2 * n + d) / (2 * d));
  }

  /* ---------- parsing ---------- */

  // Accepts "", "8", "7.5", "8:30", "22:38:04". Returns {ok, seconds, error}.
  function parseDuration(input) {
    const s = String(input == null ? "" : input).trim();
    if (s === "") return { ok: true, seconds: 0 };
    let m = s.match(/^(\d+)(?:\.(\d+))?$/);
    if (m) {
      // plain hours, possibly decimal: compute exactly with integers
      const frac = m[2] || "";
      const denom = Math.pow(10, frac.length);
      const secs = parseInt(m[1], 10) * 3600 + divRound((frac ? parseInt(frac, 10) : 0) * 3600, denom);
      return { ok: true, seconds: secs };
    }
    m = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
    if (!m) return { ok: false, seconds: 0, error: "Use HH:MM:SS, e.g. 8:30:00" };
    const h = parseInt(m[1], 10), mi = parseInt(m[2], 10), se = m[3] ? parseInt(m[3], 10) : 0;
    if (mi > 59 || se > 59) return { ok: false, seconds: 0, error: "Minutes and seconds must be 0-59" };
    return { ok: true, seconds: h * 3600 + mi * 60 + se };
  }

  // Parse a decimal string into an integer with `places` decimals (half up).
  // parseFixed("63.9", 4) -> 639000 ; parseFixed("$5", 2) -> 500
  function parseFixed(input, places) {
    const s = String(input == null ? "" : input).replace(/[$₱,\s]/g, "");
    const m = s.match(/^(\d*)(?:\.(\d*))?$/);
    if (!m || (m[1] === "" && !m[2])) return null;
    const whole = m[1] ? parseInt(m[1], 10) : 0;
    const frac = (m[2] || "");
    const keep = (frac + "0".repeat(places)).slice(0, places);
    const next = frac.length > places ? parseInt(frac[places], 10) : 0;
    return whole * Math.pow(10, places) + (keep ? parseInt(keep, 10) : 0) + (next >= 5 ? 1 : 0);
  }
  const parseMoney = (v) => parseFixed(v, 2);   // -> cents
  const parseRate = (v) => parseFixed(v, 4);    // -> rate x 10000

  /* ---------- calculations ---------- */

  function decimalHours(seconds) {
    const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
    return h + m / 60 + s / 3600; // display only; money uses exact integer math
  }

  // emp: {seconds, rateCents, bankCents}
  function calcEmployee(emp) {
    const seconds = emp.seconds | 0;
    const baseCents = divRound(seconds * emp.rateCents, 3600);
    const wiseCents = divRound(baseCents * WISE_PERCENT, 100);
    const bankCents = baseCents > 0 ? emp.bankCents : 0;
    return {
      seconds,
      decimalHours: decimalHours(seconds),
      rateCents: emp.rateCents,
      baseCents,
      wiseCents,
      bankCents,
      clientCents: baseCents + wiseCents + bankCents,
    };
  }

  function calcTotals(rows) {
    const t = { seconds: 0, baseCents: 0, wiseCents: 0, bankCents: 0, clientCents: 0, payable: 0 };
    rows.forEach((r) => {
      t.seconds += r.seconds;
      t.baseCents += r.baseCents;
      t.wiseCents += r.wiseCents;
      t.bankCents += r.bankCents;
      t.clientCents += r.clientCents;
      if (r.baseCents > 0) t.payable++;
    });
    return t;
  }

  const toPhp = (usdCents, rate4) => divRound(usdCents * rate4, 10000); // -> centavos

  // Re-check every rule. Returns a list of problems (empty = all good).
  function validate(rows, totals) {
    const errs = [];
    rows.forEach((r) => {
      const base = divRound(r.seconds * r.rateCents, 3600);
      const wise = divRound(base * WISE_PERCENT, 100);
      const name = r.name || "employee";
      if (r.baseCents !== base) errs.push(name + ": Base Pay mismatch");
      if (r.wiseCents !== wise) errs.push(name + ": Wise fee is not 3% of Base Pay");
      if (r.baseCents === 0 && r.bankCents !== 0) errs.push(name + ": bank fee charged with zero pay");
      if (r.clientCents !== r.baseCents + r.wiseCents + r.bankCents) errs.push(name + ": Client Pays mismatch");
    });
    const sum = calcTotals(rows);
    ["seconds", "baseCents", "wiseCents", "bankCents", "clientCents"].forEach((k) => {
      if (sum[k] !== totals[k]) errs.push("Total " + k + " does not match the rows");
    });
    return errs;
  }

  /* ---------- formatting ---------- */

  function groupDigits(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function fmtCents(c, sym) {
    const neg = c < 0; c = Math.abs(c);
    return (neg ? "-" : "") + sym + groupDigits(Math.floor(c / 100)) + "." + String(c % 100).padStart(2, "0");
  }
  const fmtUSD = (c) => fmtCents(c, "$");
  const fmtPHP = (c) => fmtCents(c, "₱");
  const centsToNumber = (c) => c / 100;
  function fmtRate(rate4) {
    let s = (rate4 / 10000).toFixed(4).replace(/0+$/, "");
    if (/\.\d$/.test(s)) s += "0";
    if (s.endsWith(".")) s += "00";
    return s;
  }
  function fmtDuration(seconds) {
    const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  const api = {
    WISE_PERCENT, divRound, parseDuration, parseMoney, parseRate, decimalHours,
    calcEmployee, calcTotals, toPhp, validate, fmtUSD, fmtPHP, fmtRate, fmtDuration, centsToNumber,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PayCalc = api;
})(typeof window !== "undefined" ? window : this);
