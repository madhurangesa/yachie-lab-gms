/**
 * Lab GMS — UBC Research Project Budget (RPB) reader
 * lib/rpb.js
 *
 * Pure functions. parseRpb() turns the text of an RPB PDF into fields.
 * planRpb() compares those fields with the system and returns what would be
 * created or changed. Nothing here saves anything.
 */

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function fmt(n) { return (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function pad2(n) { return (n < 10 ? "0" : "") + n; }
function clean(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
function pick(text, re, i) { const m = text.match(re); return m ? clean(m[i || 1]) : ""; }

/** "10/1/2021" to "2021-10-01". */
export function usDate(s) {
  const m = String(s || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? m[3] + "-" + pad2(+m[1]) + "-" + pad2(+m[2]) : "";
}
/** "May 10, 2025" to "2025-05-10". */
function longDate(s) {
  const m = String(s || "").match(/([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/);
  if (!m) return "";
  const mi = MONTHS.indexOf(m[1].toLowerCase());
  return mi < 0 ? "" : m[3] + "-" + pad2(mi + 1) + "-" + pad2(+m[2]);
}
/** "$50,000.00", "($1,000.00)" or "-$1,000.00" to a number. */
export function rpbMoney(s) {
  const t = String(s || "");
  const n = parseFloat(t.replace(/[^0-9.]/g, ""));
  if (isNaN(n)) return 0;
  return /\(|-/.test(t) ? -n : n;
}

const MONEY = "(\\(?-?\\$[\\d,]+(?:\\.\\d+)?\\)?)";
const DATE = "(\\d{1,2}\\/\\d{1,2}\\/\\d{4})";

function review(text, label) {
  const m = text.match(new RegExp(label + "\\s+(Yes|No)(?:[ \\t]+([A-Z]\\d{2}-\\d+))?(?:[ \\t]+" + DATE + ")?"));
  if (!m) return null;
  return { required: m[1] === "Yes", certificate: m[2] || "", expires: m[3] ? usDate(m[3]) : "" };
}

/** Read the fields of an RPB from its text. Returns { error } if it is not an RPB. */
export function parseRpb(text) {
  const t = String(text || "").replace(/\r/g, "").replace(/[ \t]+/g, " ");
  if (!/Research Project Budget/i.test(t) || !/Grant ID:\s*GR\d+/.test(t)) {
    return { error: "This does not look like a UBC Research Project Budget (RPB)." };
  }
  const head = t.match(/([A-Z][a-z]+ \d{1,2}, \d{4})\s+Batch #:\s*([\d-]+)\s*\|\s*([A-Za-z ]+?)\s+FAS #:\s*(\S+)/);
  const nameM = t.match(/Grant Name:\s*([A-Z0-9]{4})\s+(GR\d+)\s+([\s\S]*?)\s*Cost Center:/);
  const awardM = t.match(/Award Number:\s*(AWD-\d+)\s*\n?\s*([^\n]*)/);
  const period = t.match(new RegExp("Project Period:\\s*" + DATE + "\\s+to\\s+" + DATE));
  const useFunds = t.match(new RegExp("Authority to Use Funds Period:\\s*" + DATE + "\\s+to\\s+" + DATE));

  const budgets = [];
  const rowRe = new RegExp("^(Future Years?|Current Year|Prior [Yy]ears?|Previous[^\\n$]*?)\\s+([\\d-]+)\\s+" + DATE + "\\s+" + DATE + "\\s+" + MONEY + "\\s+" + MONEY + "\\s+" + MONEY, "gm");
  let m;
  while ((m = rowRe.exec(t))) {
    budgets.push({ label: clean(m[1]), year: m[2], start: usDate(m[3]), end: usDate(m[4]), initial: rpbMoney(m[5]), change: rpbMoney(m[6]), final: rpbMoney(m[7]) });
  }
  budgets.sort(function (a, b) { return a.start < b.start ? -1 : 1; });
  const totM = t.match(new RegExp("TOTAL:\\s*" + MONEY + "\\s+" + MONEY + "\\s+" + MONEY));
  const rateM = t.match(/Rate Agreement:\s*([\d.]+)%\s*([^\n]*)/);
  // The email can wrap onto a second line in the PDF, so join the pieces back together.
  const orsBlock = t.match(/ORS Contact:\s*([\s\S]*?)\s*RF Contact:/);
  const orsParts = orsBlock ? orsBlock[1].split(",") : [];
  const ors = orsParts.length > 1 ? [null, orsParts[0], orsParts.slice(1).join(",").replace(/\s+/g, "")] : null;
  const rf = t.match(/RF Contact:\s*([^\n]*?)\s*\n?\s*Email:\s*(\S+@\S+)/);
  const comments = t.match(/Comments:\s*([\s\S]*?)\s*Reviews:/);
  const awardLabel = awardM ? clean(awardM[2]) : "";
  const yearM = awardLabel.match(/(20\d{2})/) || (period ? [null, usDate(period[1]).slice(0, 4)] : null);

  const out = {
    date: head ? longDate(head[1]) : "",
    batch: head ? head[2] : pick(t, /Batch #:\s*([\d-]+)/),
    status: head ? clean(head[3]) : "",
    fas: head ? head[4] : pick(t, /FAS #:\s*(\S+)/),
    awardType: pick(t, /Award Type:\s*([A-Za-z]+)/),
    grantId: pick(t, /Grant ID:\s*(GR\d+)/),
    wdCode: nameM ? nameM[1] : "",
    grantName: nameM ? clean(nameM[1] + " " + nameM[2] + " " + nameM[3]) : "",
    awardNumber: awardM ? awardM[1] : "",
    awardLabel: awardLabel,
    year: yearM ? yearM[1] : "",
    costCenter: pick(t, /Cost Center:\s*(CC\d+)/),
    fund: pick(t, /Fund:\s*(FD\d+)/),
    pi: clean(pick(t, /Primary Grant Manager:\s*([\s\S]*?)\s*PI Email:/).split(",").reverse().join(" ")),
    sponsor: pick(t, /Sponsor\/Program:\s*([\s\S]*?)\s*(?:Sponsor Reference Number:|Title:)/),
    sponsorRef: pick(t, /Sponsor Reference Number:\s*(\S+)/),
    title: pick(t, /Title:\s*([\s\S]*?)\s*Main Location:/),
    projectStart: period ? usDate(period[1]) : "",
    projectEnd: period ? usDate(period[2]) : "",
    useFundsStart: useFunds ? usDate(useFunds[1]) : "",
    useFundsEnd: useFunds ? usDate(useFunds[2]) : "",
    budgets: budgets,
    total: totM ? { initial: rpbMoney(totM[1]), change: rpbMoney(totM[2]), final: rpbMoney(totM[3]) } : null,
    rate: rateM ? parseFloat(rateM[1]) : null,
    rateText: rateM ? clean(rateM[1] + "% " + rateM[2]) : "",
    finEndMonth: pick(t, /Financial End Month:\s*([A-Za-z]+)/),
    payFrequency: pick(t, /Payment Method Frequency:\s*([A-Za-z-]+)/),
    billing: pick(t, /Billing Method:\s*([^\n]*)/),
    orsContact: ors ? { name: clean(ors[1]), email: ors[2] } : null,
    rfContact: rf ? { name: clean(rf[1]), email: rf[2] } : null,
    reviews: {
      human: review(t, "Human Subjects"),
      animal: review(t, "Animal Subjects"),
      biosafety: review(t, "Biosafety"),
    },
    comments: comments ? clean(comments[1]) : "",
  };
  // Money can be spent until the later of the project end and the authority to use funds.
  out.spendUntil = out.useFundsEnd && out.useFundsEnd > out.projectEnd ? out.useFundsEnd : out.projectEnd;
  const sumFinal = budgets.reduce(function (s, b) { return s + b.final; }, 0);
  out.warnings = [];
  if (!budgets.length) out.warnings.push("No budget rows were found.");
  else if (out.total && Math.abs(sumFinal - out.total.final) > 0.01) out.warnings.push("The budget rows add up to " + sumFinal.toFixed(2) + " but the RPB total is " + out.total.final.toFixed(2) + ".");
  if (!out.wdCode) out.warnings.push("The four-character Workday code was not found in the grant name.");
  if (!out.projectStart) out.warnings.push("The project period was not found.");
  out.error = null;
  return out;
}

/** The short sponsor name, for the Funder box: "Genome British Columbia / X" to "Genome British Columbia". */
export function shortSponsor(rpb) {
  const fromLabel = clean(String(rpb.awardLabel || "").replace(/20\d{2}/, ""));
  return fromLabel || clean(String(rpb.sponsor || "").split(" / ")[0]);
}

/** The grant this RPB belongs to: by Grant ID if one was imported before, otherwise by Workday code. */
export function findGrant(grants, rpb) {
  const list = grants || [];
  const byId = list.find(function (g) { return g && g.rpb && g.rpb.grantId && g.rpb.grantId === rpb.grantId; });
  if (byId) return byId;
  if (!rpb.wdCode) return null;
  const c = rpb.wdCode.toUpperCase();
  return list.find(function (g) { return g && String(g.code || "").toUpperCase().indexOf(c) === 0; }) || null;
}

/**
 * Work out what importing this RPB would do.
 * mode "new": the grant to create and the money-in lines to add.
 * mode "update": field changes and budget changes against the last RPB on file.
 */
export function planRpb(data, rpb, fc0) {
  const fc0Date = String(fc0).slice(0, 10);
  const grant = findGrant(data.grants, rpb);
  const rate = rpb.rate === null ? null : rpb.rate / 100;

  if (!grant) {
    const before = rpb.projectStart && rpb.projectStart < fc0Date;
    return {
      mode: "new", grant: null,
      draft: {
        code: (rpb.wdCode || rpb.grantId) + (rpb.year ? "-" + rpb.year : ""),
        funder: shortSponsor(rpb),
        fullName: rpb.title,
        type: "Operating",
        startDate: rpb.projectStart,
        endDate: rpb.spendUntil,
        totalAward: 0,
        idcRate: rate === null ? 0 : rate,
        idcExempt: rate === 0,
        notes: "Created from RPB " + rpb.batch + " (" + rpb.date + ")",
      },
      startsBeforeForecast: !!before,
      // One money-in line per budget year. Years that began before the forecast start are
      // left unticked: that money belongs in the opening balance instead.
      inflows: rpb.budgets.filter(function (b) { return Math.abs(b.final) >= 0.01; }).map(function (b) {
        return { key: b.start, date: b.start, amount: b.final, label: "Year " + b.year + " budget", on: b.start >= fc0Date };
      }),
      fields: [],
    };
  }

  const fields = [];
  const add = function (key, label, now, next, show) {
    if (next === "" || next === null || next === undefined) return;
    if (String(now == null ? "" : now) === String(next)) return;
    fields.push({ key: key, label: label, now: now, next: next, showNow: show ? show(now) : String(now == null || now === "" ? "(empty)" : now), showNext: show ? show(next) : String(next), on: true });
  };
  const pct = function (v) { return v === "" || v == null ? "(empty)" : (Math.round(+v * 10000) / 100) + "%"; };
  add("endDate", "Spend-until date", grant.endDate || "", rpb.spendUntil);
  if (rate !== null) add("idcRate", "Indirect cost rate", grant.idcExempt ? 0 : (+grant.idcRate || 0), rate, pct);
  if (!grant.fullName) add("fullName", "Title", "", rpb.title);
  if (!grant.funder) add("funder", "Funder", "", shortSponsor(rpb));

  // Budget changes against the last RPB on file for this grant.
  const prev = (grant.rpb && Array.isArray(grant.rpb.budgets)) ? grant.rpb.budgets : null;
  const prevBy = {};
  (prev || []).forEach(function (b) { prevBy[b.start] = b; });
  const inflows = [];
  rpb.budgets.forEach(function (b) {
    const was = prev ? (prevBy[b.start] ? prevBy[b.start].final : 0) : null;
    if (prev) {
      const diff = Math.round((b.final - was) * 100) / 100;
      if (Math.abs(diff) < 0.01) return;
      inflows.push({ key: b.start, date: b.start, amount: diff, label: "Year " + b.year + " budget changed from " + fmt(was) + " to " + fmt(b.final), on: true });
    } else if (Math.abs(b.final) >= 0.01) {
      // First RPB for a grant that is already in the system: its money is probably entered
      // already, so nothing is ticked.
      inflows.push({ key: b.start, date: b.start, amount: b.final, label: "Year " + b.year + " budget", on: false });
    }
  });
  return {
    mode: "update", grant: grant, draft: null, fields: fields, inflows: inflows,
    firstRpb: !prev,
    sameAsOnFile: !!(grant.rpb && grant.rpb.batch === rpb.batch && grant.rpb.date === rpb.date),
    existingInflows: (data.inflows || []).filter(function (f) { return f && f.grantId === grant.id; }),
  };
}

/** The RPB facts kept on the grant. The PDF itself is not stored. */
export function rpbRecord(rpb, fileName, userName) {
  const keep = ["date", "batch", "status", "fas", "awardType", "grantId", "wdCode", "grantName", "awardNumber", "awardLabel", "costCenter", "fund",
    "sponsor", "sponsorRef", "title", "projectStart", "projectEnd", "useFundsStart", "useFundsEnd", "spendUntil", "budgets", "total",
    "rate", "rateText", "finEndMonth", "payFrequency", "billing", "orsContact", "rfContact", "reviews", "comments"];
  const out = {};
  keep.forEach(function (k) { out[k] = rpb[k]; });
  out.fileName = fileName || "";
  out.importedAt = new Date().toISOString();
  out.importedBy = userName || "";
  return out;
}
