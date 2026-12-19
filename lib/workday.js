/**
 * Lab GMS — reading Workday exports
 * lib/workday.js
 *
 * Pure functions, no React. They turn the rows of a Workday Excel export into
 * something the import screen can preview. Two files are understood:
 *
 *  1. Expense detail  (click a total in the Grants Ledger Summary, then export)
 *     One row per ledger line, with a Worktags cell that names the grant and
 *     the spend category.
 *  2. Grants Ledger Summary  (the report itself, exported)
 *     One row per ledger account, one column per fiscal month.
 */

export const SKIP = "__skip__";

const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };

function txt(v) {
  return v === null || v === undefined ? "" : String(v).trim();
}
function pad2(n) { return (n < 10 ? "0" : "") + n; }

/** Any date-like cell to "YYYY-MM". Handles Date, Excel serial number and text. */
export function toYm(v) {
  if (v instanceof Date && !isNaN(v)) return v.getUTCFullYear() + "-" + pad2(v.getUTCMonth() + 1);
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1);
  }
  const s = txt(v);
  let m = s.match(/^(\d{4})-(\d{1,2})/);
  if (m) return m[1] + "-" + pad2(+m[2]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + "-" + pad2(+m[1]);
  return null;
}

/** "(1,234.50)" or "$1,234.50" or 1234.5 to a number. */
export function toAmount(v) {
  if (typeof v === "number") return v;
  const s = txt(v);
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s);
  const n = parseFloat(s.replace(/[^0-9.]/g, ""));
  if (isNaN(n)) return null;
  return neg ? -n : n;
}

/** UBC fiscal years run April to March: "FY2027 - Apr" is 2026-04, "FY2027 - Jan" is 2027-01. */
export function fyMonthToYm(label) {
  const m = txt(label).match(/^FY(\d{4})\s*-\s*([A-Z][a-z]{2})/);
  if (!m || !MONTHS[m[2]]) return null;
  const mo = MONTHS[m[2]];
  const year = mo >= 4 ? +m[1] - 1 : +m[1];
  return year + "-" + pad2(mo);
}

/** Pull one "Label: value" entry out of a Worktags cell. */
export function worktag(cell, label) {
  const parts = txt(cell).split(/\n+/);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].trim();
    if (p.indexOf(label + ":") === 0) return p.slice(label.length + 1).trim();
  }
  return "";
}

/** "5100:Benefits" to payroll, "6400:Indirect Cost of Research" to idc, the rest to research. */
export function lineKind(ledger) {
  const code = txt(ledger).slice(0, 4);
  if (/^5\d\d\d$/.test(code)) return "payroll";
  if (code === "6400") return "idc";
  return "research";
}

/** A starting guess for a Workday spend category. The user confirms or changes it. */
export function suggestCategory(key, cats) {
  const k = txt(key).toLowerCase();
  const has = function (c) { return cats.indexOf(c) >= 0 ? c : null; };
  if (/indirect cost/.test(k)) return SKIP;
  if (/sequenc/.test(k)) return has("Sequencing-NGS");
  if (/animal/.test(k)) return has("Animals-PerDiem");
  if (/research suppl|lab(oratory)? suppl|chemical/.test(k)) return has("Consumables-MolBio");
  if (/laboratory serv|professional/.test(k)) return has("Services-Core");
  if (/software|comput|cloud/.test(k)) return has("Computing-Cloud");
  if (/maintenance|repair/.test(k)) return has("Services-Maintenance");
  if (/travel|accommodation|airfare|conference|registration|meal|hospitality|catering/.test(k)) return has("Travel");
  return null;
}

function findHeader(rows, needed) {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const cells = (rows[i] || []).map(txt);
    if (needed.every(function (n) { return cells.indexOf(n) >= 0; })) return { index: i, cells: cells };
  }
  return null;
}

/** Which of the two exports is this? */
export function detectKind(rows) {
  if (findHeader(rows, ["Accounting Date", "Ledger Account", "Worktags", "Amount"])) return "detail";
  let hasLedger = false, hasMonth = false;
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const r = rows[i] || [];
    if (r.some(function (c) { return txt(c) === "Ledger Account"; })) hasLedger = true;
    if (!/^(Period|Time Period)$/.test(txt(r[0])) && r.some(function (c) { return fyMonthToYm(c); })) hasMonth = true;
  }
  return hasLedger && hasMonth ? "summary" : null;
}

/** Expense detail export to a flat list of lines. */
export function parseDetail(rows) {
  const head = findHeader(rows, ["Accounting Date", "Ledger Account", "Worktags", "Amount"]);
  if (!head) return { lines: [], skipped: 0, error: "This does not look like a Workday expense detail export." };
  const col = function (name) { return head.cells.indexOf(name); };
  const cDate = col("Accounting Date"), cLedger = col("Ledger Account"), cTags = col("Worktags"), cAmt = col("Amount");
  const cWho = col("Supplier, Customer or Employee"), cMerchant = col("Credit Card Merchant Name");
  const cMemo = col("Line Memo"), cInvMemo = col("Invoice Memo");
  const lines = [];
  let skipped = 0;
  for (let i = head.index + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const ym = toYm(r[cDate]);
    const amount = toAmount(r[cAmt]);
    const ledger = txt(r[cLedger]);
    if (!ym || amount === null || !ledger) { if (r.some(function (c) { return txt(c); })) skipped++; continue; }
    const grantTag = worktag(r[cTags], "Grant");
    const spendCat = worktag(r[cTags], "Spend Category");
    lines.push({
      ym: ym,
      grantCode: (grantTag.match(/^[A-Z0-9]{4}\b/) || [""])[0],
      grantLabel: grantTag,
      ledger: ledger,
      kind: lineKind(ledger),
      key: lineKind(ledger) === "idc" ? "Indirect Cost of Research" : (spendCat || ledger.replace(/^\d{4}:/, "")),
      amount: amount,
      who: txt(cWho >= 0 ? r[cWho] : "") || txt(cMerchant >= 0 ? r[cMerchant] : ""),
      memo: txt(cMemo >= 0 ? r[cMemo] : "") || txt(cInvMemo >= 0 ? r[cInvMemo] : ""),
    });
  }
  return { lines: lines, skipped: skipped, error: lines.length ? null : "No ledger lines were found in this file." };
}

/** Grants Ledger Summary export to per-account, per-month totals. */
export function parseSummary(rows) {
  let grantLabel = "";
  let headIndex = -1;
  let monthCols = [];
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const r = rows[i] || [];
    for (let j = 0; j < r.length; j++) {
      const c = txt(r[j]);
      if (!grantLabel && c.indexOf("Grant:") === 0) grantLabel = c.slice(6).trim();
    }
    // The month header is the row with the most fiscal-month cells. The report's
    // own "Period" setting near the top also names a month, so that row is ignored.
    if (/^(Period|Time Period)$/.test(txt(r[0]))) continue;
    const cols = [];
    r.forEach(function (c, j) { const ym = fyMonthToYm(c); if (ym) cols.push({ j: j, ym: ym }); });
    if (cols.length > monthCols.length) { headIndex = i; monthCols = cols; }
  }
  if (headIndex < 0) return { error: "This does not look like a Grants Ledger Summary export." };
  const accounts = [];
  for (let i = headIndex + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const name = txt(r.find(function (c) { return txt(c); }));
    if (!/^\d{4}:/.test(name)) continue;
    const byMonth = {};
    monthCols.forEach(function (mc) { byMonth[mc.ym] = toAmount(r[mc.j]) || 0; });
    accounts.push({ ledger: name, kind: lineKind(name), isExpense: /^[5-9]\d\d\d:/.test(name) && !/^9800/.test(name), byMonth: byMonth });
  }
  return {
    error: accounts.length ? null : "No ledger accounts were found in this file.",
    grantLabel: grantLabel,
    grantCode: (grantLabel.match(/^[A-Z0-9]{4}\b/) || [""])[0],
    months: monthCols.map(function (m) { return m.ym; }),
    accounts: accounts,
  };
}

/** Match a Workday grant code such as "QJJA" to a grant in the system (code "QJJA-2025"). */
export function matchGrant(grants, code) {
  if (!code) return null;
  const c = code.toUpperCase();
  return (grants || []).find(function (g) { return g && txt(g.code).toUpperCase().indexOf(c) === 0; }) || null;
}

/**
 * Group detail lines into what would be written to the Research tab.
 * Returns one block per grant and month, each with the category totals.
 */
export function buildPlan(lines, grants, wdMap) {
  const blocks = {};
  const unknownGrants = {};
  const keys = {};
  lines.forEach(function (l) {
    const g = matchGrant(grants, l.grantCode);
    if (!g) { unknownGrants[l.grantLabel || "(no grant)"] = (unknownGrants[l.grantLabel || "(no grant)"] || 0) + l.amount; return; }
    const id = g.id + "|" + l.ym;
    const b = blocks[id] || (blocks[id] = { id: id, grantId: g.id, grantCode: g.code, ym: l.ym, payroll: 0, payBy: {}, skipped: 0, untagged: 0, cats: {}, lineCount: 0 });
    b.lineCount++;
    if (l.kind === "payroll") {
      b.payroll += l.amount;
      // Keep who each salary line was for, split into salary and benefits (ledger 5100 is benefits).
      const who = l.who || "(no employee on the line)";
      const e = b.payBy[who] || (b.payBy[who] = { s: 0, b: 0 });
      if (/^5100\b/.test(l.ledger)) e.b += l.amount; else e.s += l.amount;
      return;
    }
    const k = keys[l.key] || (keys[l.key] = { key: l.key, lines: 0, total: 0 });
    k.lines++; k.total += l.amount;
    const target = wdMap[l.key];
    if (!target) { b.untagged += l.amount; return; }
    if (target === SKIP) { b.skipped += l.amount; return; }
    const c = b.cats[target] || (b.cats[target] = { category: target, total: 0, lines: 0, from: {} });
    c.total += l.amount; c.lines++; c.from[l.key] = true;
  });
  const list = Object.values(blocks).sort(function (a, b) { return a.grantCode === b.grantCode ? (a.ym < b.ym ? -1 : 1) : (a.grantCode < b.grantCode ? -1 : 1); });
  list.forEach(function (b) {
    b.research = Object.values(b.cats).reduce(function (s, c) { return s + c.total; }, 0);
  });
  return {
    blocks: list,
    keys: Object.values(keys).sort(function (a, b) { return Math.abs(b.total) - Math.abs(a.total); }),
    unknownGrants: unknownGrants,
  };
}

/** What the system already holds for one grant and month. */
export function existingForMonth(research, grantId, ym) {
  let imported = 0, manual = 0;
  (research || []).forEach(function (r) {
    if (!r || r.grantId !== grantId) return;
    if (r.from && ym < r.from) return;
    if (r.to && ym > r.to) return;
    if (r.source === "workday") { if (r.wdMonth === ym) imported += +r.monthlyBase || 0; }
    else manual += +r.monthlyBase || 0;
  });
  return { imported: imported, manual: manual };
}

/** The Research rows to write for the chosen blocks. */
export function rowsForBlocks(blocks, fileName, makeId) {
  const out = [];
  const stamp = new Date().toISOString().slice(0, 10);
  blocks.forEach(function (b) {
    Object.values(b.cats).forEach(function (c) {
      const amount = Math.round(c.total * 100) / 100;
      if (!amount) return;
      out.push({
        id: makeId(),
        grantId: b.grantId,
        category: c.category,
        monthlyBase: String(amount),
        escalation: 0,
        from: b.ym,
        to: b.ym,
        notes: "Workday import " + stamp + " (" + fileName + "): " + c.lines + " line" + (c.lines === 1 ? "" : "s") + ". Workday categories: " + Object.keys(c.from).sort().join(", ") + ".",
        source: "workday",
        wdMonth: b.ym,
      });
    });
  });
  return out;
}
