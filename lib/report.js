/**
 * Lab GMS — quarterly report figures
 * lib/report.js
 *
 * Pure functions: they read the saved data and the forecast and return the
 * numbers shown on the Quarterly report page. Nothing here changes any data.
 *
 * Quarters follow the UBC fiscal year (April to March):
 * FY2027 Q1 = Apr to Jun 2026, Q2 = Jul to Sep, Q3 = Oct to Dec, Q4 = Jan to Mar 2027.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const HORIZON = 60;
function dollars(n) { return "$" + Math.abs(Math.round(n)).toLocaleString("en-CA"); } // months looked ahead when working out how long a grant lasts

function pad2(n) { return (n < 10 ? "0" : "") + n; }
function parts(ym) { const p = String(ym).split("-"); return [parseInt(p[0], 10), parseInt(p[1], 10)]; }

export function ymAdd(ym, n) {
  const [y, m] = parts(ym);
  const t = y * 12 + (m - 1) + n;
  return Math.floor(t / 12) + "-" + pad2((t % 12) + 1);
}
export function ymDiff(a, b) { const [ay, am] = parts(a); const [by, bm] = parts(b); return (ay - by) * 12 + (am - bm); }
export function ymLabel(ym) { const [y, m] = parts(ym); return MONTHS[m - 1] + " " + y; }
export function ymShort(ym) { return MONTHS[parts(ym)[1] - 1]; }

/** The fiscal quarter that holds a month. */
export function quarterOf(ym) {
  const [y, m] = parts(ym);
  const fy = m >= 4 ? y + 1 : y;
  const q = m >= 4 ? Math.floor((m - 4) / 3) + 1 : 4;
  const startMonth = [4, 7, 10, 1][q - 1];
  const start = (q === 4 ? fy : fy - 1) + "-" + pad2(startMonth);
  const months = [start, ymAdd(start, 1), ymAdd(start, 2)];
  return {
    key: "FY" + fy + "-Q" + q,
    label: "FY" + fy + " Q" + q,
    range: ymShort(months[0]) + " to " + ymLabel(months[2]),
    months: months, start: months[0], end: months[2],
  };
}

/** Every quarter from the forecast start to today, newest first. */
export function listQuarters(fc0Ym, todayYm) {
  const out = [];
  let q = quarterOf(todayYm);
  const first = quarterOf(fc0Ym).start;
  for (let i = 0; i < 40 && q.start >= first; i++) { out.push(q); q = quarterOf(ymAdd(q.start, -1)); }
  return out;
}

function yearsBetween(startDate, ym) {
  if (!startDate) return 0;
  const s = new Date(startDate + "T00:00:00Z");
  const t = new Date(ym + "-01T00:00:00Z");
  return Math.max(0, (t - s) / 31557600000);
}

/**
 * Build the report for one quarter.
 * forecastFn(n) must return the same monthly forecast rows the dashboard uses.
 */
export function buildReport(data, fc0, quarter, forecastFn, todayYm) {
  const fc0Ym = String(fc0).slice(0, 7);
  const grants = (data.grants || []).filter(function (g) { return g && g.active; });
  const research = data.research || [];
  const inflows = data.inflows || [];
  const wdPayroll = (data.wdPayroll && typeof data.wdPayroll === "object") ? data.wdPayroll : {};
  const idx = function (ym) { return ymDiff(ym, fc0Ym); };
  const qMonths = quarter.months.filter(function (ym) { return idx(ym) >= 0; });
  const endIdx = idx(quarter.end);
  const startIdx = idx(quarter.start);
  const rows = forecastFn(Math.max(endIdx + 1 + HORIZON, 1)) || [];
  const cell = function (i, key) { return (rows[i] && rows[i][key]) || 0; };

  const flags = [];
  const byCat = {};
  const perGrant = grants.map(function (g, gi) {
    let pers = 0, res = 0, idc = 0, inflow = 0, resActual = 0, resManual = 0;
    const cats = {};
    const actualMonths = [];
    let wdPay = 0, sysPayForWd = 0, wdPayMonths = 0;
    qMonths.forEach(function (ym) {
      const i = idx(ym);
      pers += cell(i, "p" + gi); res += cell(i, "r" + gi); idc += cell(i, "idc" + gi);
      let hasActual = false;
      research.forEach(function (r) {
        if (!r || r.grantId !== g.id) return;
        if (r.from && ym < String(r.from).slice(0, 7)) return;
        if (r.to && ym > String(r.to).slice(0, 7)) return;
        const amt = (+r.monthlyBase || 0) * Math.pow(1 + (+r.escalation || 0), Math.floor(yearsBetween(g.startDate || fc0, ym)));
        const cat = r.category || "General";
        cats[cat] = (cats[cat] || 0) + amt;
        byCat[cat] = (byCat[cat] || 0) + amt;
        if (r.source === "workday") { resActual += amt; hasActual = true; } else resManual += amt;
      });
      const key = g.id + "|" + ym;
      if (wdPayroll[key] !== undefined) {
        hasActual = true; wdPayMonths++;
        wdPay += +wdPayroll[key] || 0;
        sysPayForWd += cell(i, "p" + gi);
      }
      if (hasActual) actualMonths.push(ym);
    });
    inflows.forEach(function (f) {
      if (!f || f.grantId !== g.id || !f.date) return;
      const ym = String(f.date).slice(0, 7);
      if (ym >= quarter.start && ym <= quarter.end) inflow += +f.amount || 0;
    });
    const startBal = startIdx > 0 ? cell(startIdx - 1, "b" + gi) : (+g.totalAward || 0);
    const endBal = endIdx >= 0 ? cell(endIdx, "b" + gi) : (+g.totalAward || 0);

    // How long the money lasts after this quarter.
    const endYm = g.endDate ? String(g.endDate).slice(0, 7) : "";
    const grantEndIdx = endYm ? idx(endYm) : null;
    let negIdx = -1;
    for (let i = Math.max(endIdx + 1, 0); i < rows.length; i++) { if (cell(i, "b" + gi) < 0) { negIdx = i; break; } }
    let outlook, status = "ok", monthsLeft = null, balanceAtEnd = null;
    if (endYm && endYm < quarter.start) {
      outlook = "Grant ended " + ymLabel(endYm); status = "ended";
    } else if (endBal < 0) {
      outlook = "Overspent at quarter end"; status = "bad";
      flags.push(g.code + " is overspent by " + dollars(endBal) + " at the end of the quarter.");
    } else if (negIdx >= 0 && (grantEndIdx === null || negIdx <= grantEndIdx)) {
      const outYm = ymAdd(fc0Ym, negIdx);
      monthsLeft = negIdx - endIdx - 1;
      outlook = "Runs out in " + ymLabel(outYm); status = monthsLeft <= 6 ? "bad" : "warn";
      flags.push(g.code + " runs out in " + ymLabel(outYm) + (endYm ? ", before its end date of " + ymLabel(endYm) : "") + ".");
    } else if (grantEndIdx !== null) {
      monthsLeft = Math.max(0, grantEndIdx - endIdx);
      balanceAtEnd = cell(Math.min(grantEndIdx, rows.length - 1), "b" + gi);
      outlook = "Funded to its end date";
      if (monthsLeft <= 6) {
        status = "warn";
        flags.push(g.code + " ends in " + ymLabel(endYm) + " with about " + dollars(balanceAtEnd) + " projected to be left.");
      }
    } else {
      outlook = "Funded for the next " + Math.round(HORIZON / 12) + " years or more";
    }

    const missing = qMonths.filter(function (ym) { return actualMonths.indexOf(ym) < 0 && ym <= todayYm; });
    const payDiff = wdPayMonths ? wdPay - sysPayForWd : null;
    if (payDiff !== null && Math.abs(payDiff) >= 1) {
      flags.push(g.code + ": Workday salaries are " + dollars(payDiff) + " " + (payDiff > 0 ? "higher" : "lower") + " than the People section for the imported months.");
    }
    return {
      id: g.id, code: g.code, funder: g.funder || "", endYm: endYm,
      startBal: startBal, inflow: inflow, pers: pers, res: res, idc: idc, spend: pers + res + idc, endBal: endBal,
      resActual: resActual, resEstimate: resManual, cats: cats,
      outlook: outlook, status: status, monthsLeft: monthsLeft, balanceAtEnd: balanceAtEnd,
      actualMonths: actualMonths, missingMonths: missing,
      wdPay: wdPayMonths ? wdPay : null, sysPayForWd: wdPayMonths ? sysPayForWd : null, payDiff: payDiff,
    };
  });

  // Money expected in the six months after the quarter.
  const horizonEnd = ymAdd(quarter.end, 6);
  const codeOf = {};
  grants.forEach(function (g) { codeOf[g.id] = g.code; });
  const expected = inflows.filter(function (f) {
    if (!f || !f.date || !codeOf[f.grantId]) return false;
    const ym = String(f.date).slice(0, 7);
    return ym > quarter.end && ym <= horizonEnd;
  }).map(function (f) { return { date: f.date, code: codeOf[f.grantId], amount: +f.amount || 0, notes: f.notes || "" }; })
    .sort(function (a, b) { return a.date < b.date ? -1 : 1; });

  const live = perGrant.filter(function (g) { return g.status !== "ended"; });
  const sum = function (k) { return live.reduce(function (s, g) { return s + (g[k] || 0); }, 0); };
  const noActuals = live.filter(function (g) { return g.missingMonths.length && g.spend > 0; });
  if (noActuals.length) {
    flags.push("Workday actuals are not imported yet for: " + noActuals.map(function (g) {
      return g.code + " (" + g.missingMonths.map(ymShort).join(", ") + ")";
    }).join("; ") + ". Those months show estimates.");
  }

  return {
    quarter: quarter,
    inProgress: todayYm <= quarter.end,
    grants: perGrant,
    totals: { startBal: sum("startBal"), inflow: sum("inflow"), pers: sum("pers"), res: sum("res"), idc: sum("idc"), spend: sum("spend"), endBal: sum("endBal") },
    byCat: Object.keys(byCat).map(function (c) { return { category: c, amount: byCat[c] }; })
      .filter(function (c) { return Math.abs(c.amount) >= 0.5; })
      .sort(function (a, b) { return b.amount - a.amount; }),
    expected: expected,
    expectedTotal: expected.reduce(function (s, f) { return s + f.amount; }, 0),
    flags: flags,
  };
}
