/*** Lab Grant Management System — Core Application
 * ════════════════════════════════════════════════
 * Original system developed by Madhumitha Rangesa
 * Yachie Lab · UBC School of Biomedical Engineering · Vancouver, Canada
 * github.com/madhurangesa/lab-gms · 2025
 *
 * Licensed under CC BY-NC 4.0 — free for academic research use.
 * Not for commercial use. Attribution must be preserved.
 *
 * To customise this app for your lab, edit config.js.
 * Do not modify this file unless you are adding new features.
 * ════════════════════════════════════════════════
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Head from "next/head";
import WorkdayImport from "../components/WorkdayImport";
import QuarterlyReport from "../components/QuarterlyReport";
import RpbImport from "../components/RpbImport";
import Applications from "../components/Applications";
import RpifSettings from "../components/RpifSettings";
import PaidBetween from "../components/PaidBetween";
import { Help, dateTime, lastNameKey, byLastName, byExpiry, localToday } from "../components/ui";
import {
  AreaChart, Area, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, ReferenceLine,
} from "recharts";

// ── Lab configuration (edit config.js, not this file) ───────────────────────
let LAB_CONFIG = {};
try { LAB_CONFIG = require("../config.js"); } catch(e) {}
const LAB_NAME       = LAB_CONFIG.labName       || "Yachie Lab";
const LAB_SUBTITLE   = LAB_CONFIG.labSubtitle   || "Grant Management System";
const PAGE_TITLE     = LAB_CONFIG.pageTitle      || "Lab GMS";
const HEADER_COLOR   = LAB_CONFIG.headerColor    || "#1e3a5f";
const FC0_CONFIG     = LAB_CONFIG.forecastStart  || "2025-04-01";
const CATS_CONFIG    = LAB_CONFIG.categories     || null;
const ROLES_CONFIG   = LAB_CONFIG.roles          || null;

const uid = () => Math.random().toString(36).slice(2, 9);
const f$ = (n) => { if (n == null || isNaN(n)) return "$0"; return (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString(); };
const fk = (n) => { if (n == null || isNaN(n)) return "$0"; return (n < 0 ? "-" : "") + "$" + Math.round(Math.abs(n) / 1000) + "k"; };
const fp = (n) => (+(n || 0) * 100).toFixed(1) + "%";

function addMo(base, n) {
  const d = new Date(base + "T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(1);
  return d;
}
function yrs(s, t) { if (!s) return 0; return Math.max(0, (t - new Date(s + "T00:00:00Z")) / 31557600000); }
function active(p, d) {
  // Note: we do NOT check p.active here — the active toggle is UI-only (hides from Students tab).
  // The end date is what controls when forecasting stops. payRunFrac handles partial months.
  if (!p || !p.startDate) return false;
  // Check if person has ANY active days in this month
  const year = d.getUTCFullYear(), month = d.getUTCMonth();
  const monthEnd = new Date(Date.UTC(year, month + 1, 0));
  const personStart = new Date(p.startDate + "T00:00:00Z");
  if (personStart > monthEnd) return false; // starts after this month ends
  if (p.endDate) {
    const monthStart = new Date(Date.UTC(year, month, 1));
    const personEnd = new Date(p.endDate + "T00:00:00Z");
    if (personEnd < monthStart) return false; // ended before this month started
  }
  return true;
}
function moLbl(d) { return d.toLocaleDateString("en-US", { year: "2-digit", month: "short", timeZone: "UTC" }); }
function moLeft(s) { if (!s) return null; return Math.ceil((new Date(s) - new Date()) / (1000 * 60 * 60 * 24 * 30.4)); }

const FC0 = FC0_CONFIG;
const FCN_DEFAULT = 36;
const GC = ["#185FA5","#0F6E56","#854F0B","#3B6D11","#534AB7","#993C1D","#5F5E5A","#712B13"];
const ROLES = ROLES_CONFIG || ["PhD Student","MSc Student","Postdoc","Research Associate","Research Staff","Undergraduate","Prospective Student"];
function countMonths(from, to) {
  if (!from || !to) return null;
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return Math.max(0, (ty - fy) * 12 + (tm - fm) + 1);
}

const CATS = CATS_CONFIG || ["Sequencing-NGS","Sequencing-LongRead","Sequencing-Sanger","Animals-PerDiem","Animals-Procedures","Animals-Genotyping","Consumables-MolBio","Consumables-CellCulture","DNA-Synthesis","Computing-Cloud","Services-Core","Services-Maintenance","Travel","General"];
const RS = {
  // White cards throughout. Only the ones that need attention get a coloured edge and tag.
  critical:     { bg:"bg-white", border:"border-red-400",   badge:"bg-red-50 text-red-700",     lbl:"Critical" },
  high:         { bg:"bg-white", border:"border-red-300",   badge:"bg-red-50 text-red-700",     lbl:"Urgent" },
  medium:       { bg:"bg-white", border:"border-amber-300", badge:"bg-amber-50 text-amber-800", lbl:"Review" },
  fellowship:   { bg:"bg-white", border:"border-gray-200",  badge:"bg-gray-100 text-gray-700",  lbl:"Fellowship" },
  ok:           { bg:"bg-white", border:"border-gray-200",  badge:"bg-gray-100 text-gray-700",  lbl:"On track" },
  unallocated:  { bg:"bg-white", border:"border-amber-300", badge:"bg-amber-50 text-amber-800", lbl:"Unallocated" },
};

// Returns the date (as string) from which a person has no allocation, or null if fully covered
function firstUnallocatedDate(p) {
  if (!p || !p.startDate) return null;
  const allocs = (p.allocations || []).filter((a) => a.grantId);
  if (!allocs.length) return p.startDate;

  // Find the latest allocation end date
  let latestEnd = null;
  let hasOpenEnded = false;
  allocs.forEach((a) => {
    if (!a.to) { hasOpenEnded = true; return; }
    const d = new Date(a.to + "T00:00:00Z");
    if (!latestEnd || d > latestEnd) latestEnd = d;
  });

  if (hasOpenEnded) return null; // at least one allocation goes to infinity

  if (!latestEnd) return p.startDate;

  // If person has an end date and allocations cover up to it, no gap
  if (p.endDate) {
    const personEnd = new Date(p.endDate + "T00:00:00Z");
    if (latestEnd >= personEnd) return null;
  }

  // Gap starts the day after the last allocation ends
  const gapStart = new Date(latestEnd);
  gapStart.setUTCDate(gapStart.getUTCDate() + 1);
  const today = new Date();
  // Only warn if gap is in the future
  if (gapStart < today) {
    // Gap already started — still warn
  }
  return gapStart.toISOString().slice(0, 10);
}

const ES = {
  postdocInc: 0.035, staffInc: 0.035,
  // benefits rates now per-person, not global
  // Tuition monthly rates (annual / 12)
  domPhDYr12: 708, domPhDYr3plus: 708,
  intlPhDYr12: 1833, intlPhDYr3plus: 1833,
  domMScYr12: 708, domMScYr2plus: 708,
  intlMScYr12: 1833, intlMScYr2plus: 1833,
  tuitionEscalation: 0.03,
};
const BLANK = { settings: { ...ES }, grants: [], inflows: [], people: [], research: [], fellowships: [], actuals: [], wdMap: {}, wdImports: [], wdPayroll: {}, wdPayrollBy: {}, reportNotes: {}, programs: [], applications: [], certificates: [], rpifProfile: {}, budgetCats: [] };

function safe(d) {
  if (!d || typeof d !== "object") return { settings: { ...ES }, grants: [], inflows: [], people: [], research: [], fellowships: [], actuals: [], wdMap: {}, wdImports: [], wdPayroll: {}, wdPayrollBy: {}, reportNotes: {}, programs: [], applications: [], certificates: [], rpifProfile: {}, budgetCats: [] };
  return {
    settings:    (d.settings && typeof d.settings === "object") ? d.settings : { ...ES },
    grants:      Array.isArray(d.grants)      ? d.grants      : [],
    inflows:     Array.isArray(d.inflows)     ? d.inflows     : [],
    people:      Array.isArray(d.people)      ? d.people      : [],
    research:    Array.isArray(d.research)    ? d.research    : [],
    fellowships: Array.isArray(d.fellowships) ? d.fellowships : [],
    actuals:     Array.isArray(d.actuals)     ? d.actuals     : [],
    // Workday import: saved category tags and the import history
    wdMap:       (d.wdMap && typeof d.wdMap === "object" && !Array.isArray(d.wdMap)) ? d.wdMap : {},
    wdImports:   Array.isArray(d.wdImports)   ? d.wdImports   : [],
    // Workday salaries per grant and month (for the report's check), and report notes per quarter
    wdPayroll:   (d.wdPayroll && typeof d.wdPayroll === "object" && !Array.isArray(d.wdPayroll)) ? d.wdPayroll : {},
    // Workday salary lines per grant, month and employee, for the "Paid between" panel on the People tab
    wdPayrollBy: (d.wdPayrollBy && typeof d.wdPayrollBy === "object" && !Array.isArray(d.wdPayrollBy)) ? d.wdPayrollBy : {},
    reportNotes: (d.reportNotes && typeof d.reportNotes === "object" && !Array.isArray(d.reportNotes)) ? d.reportNotes : {},
    // Grant applications: funding program cards, planned applications, certificates and the PI's RPIF details
    programs:     Array.isArray(d.programs)     ? d.programs     : [],
    applications: Array.isArray(d.applications) ? d.applications : [],
    certificates: Array.isArray(d.certificates) ? d.certificates : [],
    budgetCats:   Array.isArray(d.budgetCats)   ? d.budgetCats   : [],
    rpifProfile:  (d.rpifProfile && typeof d.rpifProfile === "object" && !Array.isArray(d.rpifProfile)) ? d.rpifProfile : {},
  };
}

// ── Tuition lookup ───────────────────────────────────────────────────────────
function getTuitionMonthly(p, md, settings) {
  const isPhD = p.role === "PhD Student";
  const isMSc = p.role === "MSc Student";
  if (!isPhD && !isMSc) return 0;

  const status = p.studentStatus || "Domestic";
  if (status === "N/A") return 0;

  const isIntl = status === "International";
  const yearInProg = Math.floor(yrs(p.startDate || FC0, md)) + 1;

  // Pick the right base rate
  let baseRate = 0;
  if (isPhD) {
    baseRate = yearInProg <= 2
      ? (isIntl ? (+settings.intlPhDYr12  || 0) : (+settings.domPhDYr12    || 0))
      : (isIntl ? (+settings.intlPhDYr3plus || 0) : (+settings.domPhDYr3plus  || 0));
  } else {
    baseRate = yearInProg <= 1
      ? (isIntl ? (+settings.intlMScYr12  || 0) : (+settings.domMScYr12    || 0))
      : (isIntl ? (+settings.intlMScYr2plus || 0) : (+settings.domMScYr2plus  || 0));
  }

  // Apply annual tuition escalation from FC0
  const esc = +settings.tuitionEscalation || 0;
  return baseRate * Math.pow(1 + esc, Math.max(0, yrs(FC0, md)));
}

// ── Fellowship offset ─────────────────────────────────────────────────────────
function getFellowshipOffset(p, md, fellowships) {
  if (!p.fellowshipId || !p.fellowshipStart) return { stipend: 0, coversTuition: false, tuitionAmount: 0 };
  const fel = (fellowships || []).find((f) => f.id === p.fellowshipId);
  if (!fel) return { stipend: 0, coversTuition: false, tuitionAmount: 0 };

  const start = new Date(p.fellowshipStart + "T00:00:00Z");
  if (md < start) return { stipend: 0, coversTuition: false, tuitionAmount: 0 };

  // Check duration
  const maxMo = +fel.maxMonths || 999;
  const moElapsed = Math.round((md - start) / (1000 * 60 * 60 * 24 * 30.4));
  if (moElapsed >= maxMo) return { stipend: 0, coversTuition: false, tuitionAmount: 0 };

  return {
    stipend:       +fel.stipendMonthly || 0,
    coversTuition: !!fel.coversTuition,
    tuitionAmount: +fel.tuitionAmount || 0,
  };
}

// ── UBC Payroll helper ────────────────────────────────────────────────────────
// UBC pays twice a month: the 15th and the last day of the month.
// Each pay run = 0.5 of monthly salary.
// For each run we check: is this person active on that date AND on this grant?
// First month: if person starts after the 15th, they only get the month-end run (0.5).
//              if they start on or before the 15th, they get both runs (1.0).
//              if they start after the last day, they get nothing (0).
// Last month: same logic in reverse for end date.
// Mid-career grant switch: whichever grant they're on ON the pay date gets that run.

function payRunFrac(alloc, person, md, grantId, allAllocs) {
  const year  = md.getUTCFullYear();
  const month = md.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const payDates = [
    new Date(Date.UTC(year, month, 15)),
    new Date(Date.UTC(year, month, lastDay)),
  ];

  let totalFrac = 0;

  payDates.forEach((payDate) => {
    // Check person is active on this pay date
    if (person.startDate) {
      const ps = new Date(person.startDate + "T00:00:00Z");
      // First month proration: if start is after the 15th, skip the 15th pay run
      if (ps > payDate) return;
    }
    if (person.endDate) {
      const pe = new Date(person.endDate + "T00:00:00Z");
      if (pe < payDate) return;
    }

    // Find which allocation is active on this specific pay date
    const activeAlloc = (allAllocs || []).find((a) => {
      if (!a || a.grantId !== grantId) return false;
      if (a.from && payDate < new Date(a.from + "T00:00:00Z")) return false;
      if (a.to   && payDate > new Date(a.to   + "T00:00:00Z")) return false;
      return true;
    });

    if (activeAlloc) {
      totalFrac += 0.5 * (+activeAlloc.fraction || 0);
    }
  });

  return totalFrac;
}

// What one person costs one grant in one month. The forecast adds these up, and the
// "Paid between" panel on the People tab shows them, so the two can never disagree.
// Returns { total, salary, benefits, tuition }: for students, salary is the stipend the grant pays.
function personGrantMonth(p, grantId, md, D) {
  const none = { total: 0, salary: 0, benefits: 0, tuition: 0 };
  if (!active(p, md)) return none;
  const allocs = Array.isArray(p.allocations) ? p.allocations : [];
  // UBC payroll logic: check the allocation on the 15th and on the last day of the month
  const payFrac = payRunFrac(null, p, md, grantId, allocs);
  if (!payFrac) return none;
  // Base monthly: a salary history row covering this month, otherwise the person's base
  const history = Array.isArray(p.salaryHistory) ? p.salaryHistory : [];
  const activeRate = history.find((h) => {
    if (!h || !h.base) return false;
    if (h.from && md < new Date(h.from + "T00:00:00Z")) return false;
    if (h.to   && md > new Date(h.to   + "T00:00:00Z")) return false;
    return true;
  });
  const sc = activeRate ? (+activeRate.base || 0) : (+p.baseMonthly || 0);
  const isStudent = ["PhD Student","MSc Student"].includes(p.role);
  // Benefits rate: the period's own rate if set, otherwise the person's
  const benRate = (activeRate && activeRate.benefitsRate) ? +activeRate.benefitsRate : (+p.benefitsRate || 0.21);
  // Tuition (students only) and fellowship offset
  const tuition = getTuitionMonthly(p, md, D.settings);
  const felOff  = getFellowshipOffset(p, md, D.fellowships || []);
  // Grant pays: stipend minus fellowship stipend (floor 0) + tuition minus fellowship tuition coverage
  const grantStipend = Math.max(0, sc - felOff.stipend);
  const grantTuition = felOff.coversTuition ? Math.max(0, tuition - felOff.tuitionAmount) : tuition;
  const grossCost = isStudent ? (grantStipend + grantTuition) : sc * (p.benefits ? 1 + benRate : 1);
  return {
    total: grossCost * payFrac,
    salary: (isStudent ? grantStipend : sc) * payFrac,
    benefits: (isStudent ? 0 : (p.benefits ? sc * benRate : 0)) * payFrac,
    tuition: (isStudent ? grantTuition : 0) * payFrac,
  };
}
function forecast(raw, fcMonths) {
  const D = safe(raw);
  const ag = D.grants.filter((g) => g && g.active);
  if (!ag.length) return [];
  const bal = {};
  ag.forEach((g) => { bal[g.id] = +g.totalAward || 0; });
  const N = fcMonths || FCN_DEFAULT;
  return Array.from({ length: N }, (_, mi) => {
    const md = addMo(FC0, mi);
    const [my, mm] = [md.getUTCFullYear(), md.getUTCMonth()];
    const row = { label: moLbl(md), tP: 0, tR: 0, tIDC: 0, tI: 0 };
    ag.forEach((g, gi) => {
      let pers = 0, res = 0, inf = 0;
      D.people.forEach((p) => {
        pers += personGrantMonth(p, g.id, md, D).total;
      });
      D.research.filter((r) => {
        if (!r || r.grantId !== g.id) return false;
        if (r.from && md < new Date(r.from + "-01T00:00:00Z")) return false;
        if (r.to   && md > new Date(r.to   + "-01T00:00:00Z")) return false;
        return true;
      }).forEach((r) => {
        res += (+r.monthlyBase || 0) * Math.pow(1 + (+r.escalation || 0), Math.floor(Math.max(0, yrs(g.startDate || FC0, md))));
      });
      const idc = (pers + (g.type === "Capital" ? 0 : res)) * (g.idcExempt ? 0 : (+g.idcRate || 0));
      D.inflows.filter((i) => i && i.grantId === g.id && i.date).forEach((i) => {
        const id = new Date(i.date + "T00:00:00Z");
        if (id.getUTCFullYear() === my && id.getUTCMonth() === mm) inf += +i.amount || 0;
      });
      bal[g.id] = (bal[g.id] || 0) + inf - pers - res - idc;
      row["b"+gi]   = Math.round(bal[g.id]);
      row["sp"+gi]  = Math.round(pers + res + idc);
      row["idc"+gi] = Math.round(idc);
      row["p"+gi]   = Math.round(pers);
      row["r"+gi]   = Math.round(res);
      row.tP += pers; row.tR += res; row.tIDC += idc; row.tI += inf;
    });
    row.tSpend = Math.round(row.tP + row.tR + row.tIDC);
    row.tI = Math.round(row.tI);
    row.net = Math.round(row.tI - row.tSpend);
    row.portBal = Math.round(ag.reduce((s, _, gi) => s + (row["b"+gi] || 0), 0));
    return row;
  });
}

// ── Compute cumulative spend by category for cap checking ────────────────────
function computeGrantSpend(data, grantId, fc) {
  const D = safe(data);
  const g = D.grants.find((g) => g.id === grantId);
  if (!g) return null;
  const gi = D.grants.filter((g) => g.active).findIndex((g) => g.id === grantId);
  if (gi < 0) return null;

  // Personnel spend: sum from forecast rows
  const totalPersonnel = fc.reduce((s, r) => {
    // We need per-category spend — recalc from people
    return s;
  }, 0);

  // Simpler: compute directly from raw data for the grant period
  const fc0 = new Date(FC0 + "T00:00:00Z");
  let personnel = 0, research = 0, travel = 0, idc = 0;

  fc.forEach((row) => {
    if (row["sp"+gi] === undefined) return;
    // Approximate personnel vs research split using per-grant data
    personnel += row["p"+gi] || 0;
    research  += row["r"+gi] || 0;
    idc       += row["idc"+gi] || 0;
  });

  // Research split: separate travel from other research
  const travelItems = D.research.filter((r) => r.grantId === grantId && r.category.toLowerCase().includes("travel"));
  const travelMonthly = travelItems.reduce((s, r) => s + (+r.monthlyBase || 0), 0);
  const travelTotal = travelMonthly * fc.length;

  return {
    personnel: Math.round(personnel),
    research:  Math.round(Math.max(0, research - travelTotal)),
    travel:    Math.round(travelTotal),
    idc:       Math.round(idc),
    total:     Math.round(personnel + research + idc),
  };
}

function recForStudent(p) {
  if (!p || !p.startDate) return null;
  // If person has an end date already set, show Departing — no further recommendation needed
  if (p.endDate) {
    const mo = moLeft(p.endDate);
    if (mo !== null && mo <= 6)  return { level:"high",   txt:"Departing within 6 months." };
    if (mo !== null && mo <= 12) return { level:"medium", txt:"Departing within 12 months." };
    return { level:"ok", txt:"End date set." };
  }
  const y = yrs(p.startDate, new Date());
  if (p.role === "PhD Student") {
    if (y >= 5) return { level:"critical",   txt:"Past 5-year mark." };
    if (y >= 4) return { level:"high",       txt:"Year 4 — graduation plan needed." };
    if (y >= 3) return { level:"medium",     txt:"Year 3 — confirm thesis scope." };
    if (y >= 2) return { level:"fellowship", txt:"Year 2 — fellowship window." };
    return              { level:"ok",        txt:"Year 1." };
  }
  if (p.role === "MSc Student") {
    if (y >= 2) return { level:"high", txt:"Year 2 — thesis completion." };
    return              { level:"ok",  txt:"Year 1." };
  }
  if (p.role === "Postdoc") {
    if (y >= 3) return { level:"medium", txt:"Year 3+ postdoc." };
    return              { level:"ok",    txt:"Active." };
  }
  return null;
}

// ── shared UI ───────────────────────────────────────────────────────────────
function Badge({ c = "blue", children }) {
  // Colour is kept for things that need attention: amber means look at this, red means act now. Everything routine is grey.
  const calm = "bg-gray-100 text-gray-700";
  const m = { blue: calm, green: calm, purple: calm, gray: calm, amber:"bg-amber-50 text-amber-800", red:"bg-red-50 text-red-700" };
  return <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${m[c]||m.blue}`}>{children}</span>;
}
// Table headings. Plain money columns are right-aligned so the figures line up.
const NUM_COLS = ["Starting balance", "Amount", "Base/mo", "Monthly/mo"];
function thc(h, extra) {
  return "py-2 font-medium " + (NUM_COLS.includes(h) ? "pr-6 text-right" : "pr-3 text-left") + (extra ? " " + extra : "");
}
function Card({ children, className = "" }) {
  return <div className={`bg-white border border-gray-200 rounded-lg p-4 ${className}`}>{children}</div>;
}
function SH({ title, action }) {
  return <div className="flex items-center justify-between mb-3"><h2 className="text-base font-medium text-gray-700">{title}</h2>{action}</div>;
}
function Btn({ onClick, children, v = "primary", sm = false, disabled = false }) {
  const base = `font-medium rounded-md cursor-pointer transition-colors ${sm?"px-3 py-1 text-xs":"px-4 py-2 text-sm"} ${disabled?"opacity-50 cursor-not-allowed":""}`;
  const s = { primary:"bg-blue-700 text-white hover:bg-blue-800", secondary:"bg-gray-100 text-gray-700 hover:bg-gray-200", danger:"text-red-600 hover:bg-red-50", ghost:"text-blue-600 hover:bg-blue-50", green:"bg-green-700 text-white hover:bg-green-800" };
  return <button className={`${base} ${s[v]||s.primary}`} onClick={onClick} disabled={disabled}>{children}</button>;
}
// Row delete in two steps: a quiet "more" button first, then a clear Yes / No.
// Stops a single stray click next to Edit from removing a row.
function RowDelete({ onDelete, what }) {
  const [ask, setAsk] = useState(false);
  if (!ask) {
    return <button title={"More: delete " + (what || "this row")} aria-label={"Delete " + (what || "this row")} onClick={() => setAsk(true)}
      className="px-2 py-1 text-sm leading-none text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md align-middle">⋯</button>;
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs align-middle ml-1">
      <span className="text-gray-600">Delete?</span>
      <button onClick={() => { setAsk(false); onDelete(); }} className="px-2 py-1 rounded-md bg-red-600 text-white hover:bg-red-700">Yes</button>
      <button onClick={() => setAsk(false)} className="px-2 py-1 rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200">No</button>
    </span>
  );
}
// The dots at the end of a row: the less-used actions for that row, and Delete with its Yes or No step.
function RowMore({ items = [], onDelete, what }) {
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  if (!open) {
    return <button title="More actions" aria-label={"More actions for " + (what || "this row")} onClick={() => setOpen(true)}
      className="px-2.5 py-1.5 text-sm leading-none text-gray-500 hover:text-gray-800 hover:bg-gray-100 rounded-md align-middle">⋯</button>;
  }
  if (ask) {
    return (
      <span className="inline-flex items-center gap-1 text-xs align-middle ml-1">
        <span className="text-gray-600">Delete?</span>
        <button onClick={() => { setAsk(false); setOpen(false); onDelete(); }} className="px-2 py-1 rounded-md bg-red-600 text-white hover:bg-red-700">Yes</button>
        <button onClick={() => { setAsk(false); setOpen(false); }} className="px-2 py-1 rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200">No</button>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 align-middle ml-1">
      {items.map((it) => <button key={it.label} onClick={() => { setOpen(false); it.onClick(); }} className="px-3 py-1 text-xs font-medium rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200">{it.label}</button>)}
      {onDelete && <button onClick={() => setAsk(true)} className="px-3 py-1 text-xs font-medium rounded-md bg-red-50 text-red-700 hover:bg-red-100">Delete</button>}
      <button aria-label="Close the actions" onClick={() => setOpen(false)} className="px-2 py-1 text-sm leading-none text-gray-500 hover:bg-gray-100 rounded-md">×</button>
    </span>
  );
}
// Click a column heading to sort by it: once for A to Z or low to high, again to reverse, a third time for the original order.
function useSort() {
  const [st, setSt] = useState({ key: null, dir: 1 });
  const toggle = (k) => setSt((p) => p.key === k ? (p.dir === 1 ? { key: k, dir: -1 } : { key: null, dir: 1 }) : { key: k, dir: 1 });
  // "base" is the order the table opens in. A heading re-sorts; equal values keep the base order.
  const apply = (rows, get, base) => {
    const ordered = base ? rows.slice().sort(base) : rows;
    const g = st.key && get[st.key];
    if (!g) return ordered;
    return ordered.slice().sort((a, b) => { const x = g(a), y = g(b); return (x < y ? -1 : x > y ? 1 : 0) * st.dir; });
  };
  return { st, toggle, apply };
}
function SortTh({ label, k, sort, right, title }) {
  const on = sort.st.key === k;
  return (
    <th className={"py-2 font-medium whitespace-nowrap " + (right ? "pr-6 text-right" : "pr-3 text-left")} aria-sort={on ? (sort.st.dir === 1 ? "ascending" : "descending") : "none"}>
      <button onClick={() => sort.toggle(k)} title={title || ("Sort by " + label.toLowerCase())} className="uppercase tracking-wide hover:text-gray-900">{label}{on ? (sort.st.dir === 1 ? " ▲" : " ▼") : ""}</button>
    </th>
  );
}
function PlainTh({ label, right, title }) {
  return <th title={title} className={"py-2 font-medium whitespace-nowrap " + (right ? "pr-6 text-right" : "pr-3 text-left")}>{label}</th>;
}
function SearchBox({ value, onChange, placeholder }) {
  return <input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)}
    className="border border-gray-300 rounded-md px-3 py-1.5 text-sm w-64 max-w-full mb-3" />;
}
// One labelled fact in an opened row.
function Fact({ label, children }) {
  return <div><div className="text-xs text-gray-500">{label}</div><div className="text-sm text-gray-800">{children || "—"}</div></div>;
}
function FL({ label, children }) {
  // The label text is also given to the control inside, so screen readers and voice control can name it.
  const one = React.isValidElement(children) && (children.type === Inp || children.type === Sel || children.type === "input" || children.type === "select" || children.type === "textarea") && !children.props["aria-label"];
  return <div><label className="block text-xs text-gray-500 mb-1">{label}</label>{one ? React.cloneElement(children, { "aria-label": String(label).replace(/\s*\*$/, "") }) : children}</div>;
}
function Inp({ className = "", ...p }) {
  return <input className={`w-full border border-gray-300 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:border-blue-400 ${className}`} {...p} />;
}
function Sel({ children, ...p }) {
  return <select className="w-full border border-gray-300 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:border-blue-400 bg-white" {...p}>{children}</select>;
}
function Metric({ label, value, sub, warn = false }) {
  return (
    <div className={`rounded-lg p-4 border flex-1 min-w-[130px] ${warn?"bg-red-50 border-red-200":"bg-white border-gray-200"}`}>
      <div className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-1">{label}</div>
      <div className={`text-2xl font-medium ${warn?"text-red-700":"text-gray-800"}`}>{value}</div>
      {sub && <div className="text-xs text-gray-400 mt-1">{sub}</div>}
    </div>
  );
}
function TT({ active: a, payload, label }) {
  if (!a || !payload || !payload.length) return null;
  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-sm p-3 text-xs">
      <div className="font-medium text-gray-700 mb-2">{label}</div>
      {payload.map((p, i) => <div key={i} style={{ color: p.color }} className="mb-0.5">{p.name}: {f$(p.value)}</div>)}
    </div>
  );
}

function PerGrantTooltip({ active: a, payload, label, fc, gi, data, grantId }) {
  if (!a || !payload || !payload.length) return null;
  const row = fc.find((r) => r.label === label);
  if (!row) return null;
  const bal   = row["b"+gi];
  const spend = row["sp"+gi];
  const pers  = row["p"+gi];
  const res   = row["r"+gi];
  const idc   = row["idc"+gi];

  // Build per-person breakdown for this month
  const D = safe(data);
  const g = D.grants.find((g) => g.id === grantId);

  // Find the forecast month date from FC0
  const fc0 = new Date(FC0 + "T00:00:00Z");
  const rowIdx = fc.findIndex((r) => r.label === label);
  const md = addMo(FC0, rowIdx);

  const personBreakdown = D.people
    .filter((p) => {
      if (!active(p, md)) return false;
      const allocs = Array.isArray(p.allocations) ? p.allocations : [];
      const alloc = allocs.find((al) => {
        if (!al || al.grantId !== grantId) return false;
        if (al.from && md < new Date(al.from + "T00:00:00Z")) return false;
        if (al.to   && md > new Date(al.to   + "T00:00:00Z")) return false;
        return true;
      });
      return !!alloc;
    })
    .map((p) => {
      const allocs = Array.isArray(p.allocations) ? p.allocations : [];
      const alloc = allocs.find((al) => {
        if (!al || al.grantId !== grantId) return false;
        if (al.from && md < new Date(al.from + "T00:00:00Z")) return false;
        if (al.to   && md > new Date(al.to   + "T00:00:00Z")) return false;
        return true;
      });
      const frac = +(alloc || {}).fraction || 0;

      // Resolve base
      const history = Array.isArray(p.salaryHistory) ? p.salaryHistory : [];
      const activeRate = history.find((h) => {
        if (!h || !h.base) return false;
        if (h.from && md < new Date(h.from + "T00:00:00Z")) return false;
        if (h.to   && md > new Date(h.to   + "T00:00:00Z")) return false;
        return true;
      });
      const baseThisMonth = activeRate ? (+activeRate.base || 0) : (+p.baseMonthly || 0);

      const isStudent = ["PhD Student","MSc Student"].includes(p.role);
      const isPostdoc = p.role === "Postdoc";
      const benRate   = (activeRate && activeRate.benefitsRate) ? +activeRate.benefitsRate : (+p.benefitsRate || 0.21);
      const sc        = baseThisMonth;

      const tuition  = getTuitionMonthly(p, md, D.settings);
      const felOff   = getFellowshipOffset(p, md, D.fellowships || []);
      const grantStipend = Math.max(0, sc - felOff.stipend);
      const grantTuition = felOff.coversTuition ? Math.max(0, tuition - felOff.tuitionAmount) : tuition;
      const grossCost    = isStudent
        ? (grantStipend + grantTuition)
        : sc * (p.benefits ? 1 + benRate : 1);
      const costThisGrant = Math.round(grossCost * frac);

      // Build breakdown label
      const parts = [];
      if (!isStudent && p.benefits) parts.push("incl. " + fp(benRate) + " benefits");
      if (tuition > 0 && grantTuition > 0) parts.push("incl. " + f$(Math.round(grantTuition)) + " tuition");
      if (felOff.stipend > 0) parts.push("–" + f$(felOff.stipend) + " fellowship");

      return { name: p.name || p.role, cost: costThisGrant, parts, frac };
    })
    .filter((p) => p.cost > 0)
    .sort((a, b) => b.cost - a.cost);

  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-sm p-3 text-xs" style={{minWidth:220, maxWidth:300}}>
      <div className="font-medium text-gray-700 mb-2 border-b border-gray-100 pb-1">{label}</div>
      {bal !== undefined && (
        <div className="flex justify-between gap-4 mb-2">
          <span className="text-gray-500">Balance</span>
          <span className={"font-medium " + (bal < 0 ? "text-red-600" : "text-gray-800")}>{f$(bal)}</span>
        </div>
      )}
      <div className="border-t border-gray-100 pt-1">
        <div className="text-gray-400 mb-1 uppercase tracking-wide" style={{fontSize:10}}>This month spend</div>
        {spend !== undefined && (
          <div className="flex justify-between gap-4 mb-1">
            <span className="text-gray-600 font-medium">Total</span>
            <span className="font-medium text-gray-800">{f$(spend)}</span>
          </div>
        )}
        {pers !== undefined && (
          <div className="mb-1">
            <div className="flex justify-between gap-4 mb-0.5">
              <span className="text-gray-500">↳ Personnel</span>
              <span className="text-gray-700 font-medium">{f$(pers)}</span>
            </div>
            {personBreakdown.map((p, i) => (
              <div key={i} className="flex justify-between gap-2 pl-3 mb-0.5">
                <div>
                  <span className="text-gray-400">{p.name}</span>
                  {p.frac < 1 && <span className="text-gray-300 ml-1">({(p.frac*100).toFixed(0)}%)</span>}
                  {p.parts.length > 0 && (
                    <div className="text-gray-300" style={{fontSize:9}}>{p.parts.join(" · ")}</div>
                  )}
                </div>
                <span className="text-gray-500 flex-shrink-0">{f$(p.cost)}</span>
              </div>
            ))}
          </div>
        )}
        {res !== undefined && (
          <div className="flex justify-between gap-4 mb-0.5">
            <span className="text-gray-400">↳ Research</span>
            <span className="text-gray-600">{f$(res)}</span>
          </div>
        )}
        {idc !== undefined && idc > 0 && (
          <div className="flex justify-between gap-4 mb-0.5">
            <span className="text-gray-400">↳ IDC</span>
            <span className="text-gray-600">{f$(idc)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
const TAB_NAMES = { dashboard: "Dashboard", grants: "Grants", people: "People", research: "Research", students: "Lab Members", applications: "Applications", workday: "Workday import", report: "Quarterly report", settings: "Settings" };
function tabName(k) { return TAB_NAMES[k] || k; }
// How many records the data holds, counting people and costs inside applications. A drop means something was deleted.
function recordCount(d) {
  if (!d || typeof d !== "object") return 0;
  let n = 0;
  Object.keys(d).forEach(function (k) { if (Array.isArray(d[k])) n += d[k].length; });
  (Array.isArray(d.applications) ? d.applications : []).forEach(function (a) { n += ((a && a.people) || []).length + ((a && a.costs) || []).length; });
  return n;
}
function SyncStatus({ state, meta, onSync, onSave, onUndo, onRedo, canUndo, canRedo, undoTip, redoTip }) {
  const dot = state==="saved"?"bg-green-400":state==="saving"?"bg-yellow-400 animate-pulse":state==="unsaved"?"bg-orange-400":state==="error"||state==="conflict"?"bg-red-400":"bg-gray-300 animate-pulse";
  const time = meta && meta.savedAt ? new Date(meta.savedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  const msg = state==="saved" ? "Saved" + (time ? " " + time : "")
    : state==="saving" ? "Saving..."
    : state==="unsaved" ? "Unsaved changes"
    : state==="error" ? "Save failed"
    : state==="conflict" ? "Not saved: someone else saved first"
    : "Loading...";
  const tip = state==="saved" && meta ? "Saved to cloud by " + meta.savedBy + " at " + dateTime(meta.savedAt) : state==="unsaved" ? "Saves on its own in a couple of seconds" : "";
  return (
    <div className="flex items-center justify-end gap-3 text-xs mt-1" style={{color:"rgba(255,255,255,0.8)"}}>
      <span className="inline-flex items-center gap-1.5" title={tip}><span className={"w-2 h-2 rounded-full flex-shrink-0 " + dot} />{msg}</span>
      <button onClick={onUndo} disabled={!canUndo} title={undoTip} className="underline hover:text-white disabled:opacity-40 disabled:no-underline">Undo</button>
      <button onClick={onRedo} disabled={!canRedo} title={redoTip} className="underline hover:text-white disabled:opacity-40 disabled:no-underline">Redo</button>
      <button onClick={() => onSave()} disabled={state==="saving" || state==="conflict"} className="underline hover:text-white disabled:opacity-50">Save now</button>
      <button onClick={onSync} className="underline hover:text-white">Refresh from cloud</button>
    </div>
  );
}
// Shown only when a save has failed, so it cannot be missed.
function SyncBar({ state, onSync, onSave, saveError }) {
  if (state !== "error") return null;
  return (
    <div>
      <div className="px-5 py-2 flex items-center justify-between gap-4 text-xs flex-wrap bg-red-700 text-white">
        <div className="flex items-center gap-3">
          <span className="w-2 h-2 rounded-full flex-shrink-0 bg-red-300" />
          <span className="font-medium">SAVE FAILED: data is only in this browser</span>
          <span className="opacity-80">Check the Upstash settings in Vercel</span>
        </div>
        <div className="flex gap-2">
          <Btn onClick={onSync} v="secondary" sm>Refresh from cloud</Btn>
          <Btn onClick={onSave} v="green" sm>Save now</Btn>
        </div>
      </div>
      {saveError && (
        <div className="bg-red-50 border-b border-red-200 px-5 py-2 text-xs text-red-700">
          <strong>Error detail:</strong> {saveError}. Your data is safe in this browser tab but will be lost if you close it or someone else opens the app.
        </div>
      )}
    </div>
  );
}

// ── per-grant chart ──────────────────────────────────────────────────────────
function GrantSummary({ g, gi, fc }) {
  if (!g || !fc.length) return null;
  const last = fc[fc.length - 1];
  const bal = last["b"+gi] || 0;

  // Only count months where this grant is active (has spend data)
  const activeRows = fc.filter((r) => r["sp"+gi] > 0);
  const avgSpend = activeRows.length
    ? Math.round(activeRows.reduce((s, r) => s + (r["sp"+gi] || 0), 0) / activeRows.length)
    : 0;

  // Peak monthly spend
  const peakSpend = Math.max(...fc.map((r) => r["sp"+gi] || 0));

  // Months until balance hits zero
  const zeroIdx = fc.findIndex((r) => (r["b"+gi] || 0) < 0);
  const moToZero = zeroIdx === -1 ? ">" + fc.length + "mo" : zeroIdx + "mo";

  const cards = [
    ["Starting balance", f$(g.totalAward), false],
    ["Avg monthly (active months)", f$(avgSpend), false],
    ["Peak monthly", f$(peakSpend), false],
    ["Balance at forecast end", f$(bal), bal < 0],

  ];

  return (
    <div className="mt-3 grid gap-3" style={{gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))"}}>
      {cards.map(([lbl, val, warn]) => (
        <div key={lbl} className={"rounded-lg p-3 text-center " + (warn ? "bg-red-50" : "bg-gray-50")}>
          <div className="text-xs text-gray-400 mb-1">{lbl}</div>
          <div className={"text-sm font-medium " + (warn ? "text-red-600" : "text-gray-800")}>{val}</div>
        </div>
      ))}
    </div>
  );
}

function PerGrantChart({ ag, fc, data }) {
  const [sel, setSel] = useState("all");
  const selIdx = sel === "all" ? -1 : ag.findIndex((g) => g.id === sel);

  // Convert a grant end date to the nearest chart label for ReferenceLine x value
  function endLabel(g) {
    if (!g.endDate) return null;
    const end = new Date(g.endDate + "T00:00:00Z");
    const fc0 = new Date(FC0 + "T00:00:00Z");
    if (end < fc0) return null;
    // Find closest fc label
    let best = null, bestDiff = Infinity;
    fc.forEach((row) => {
      // Parse "Apr '25" style label back to approximate date
      const diff = Math.abs(end - new Date(g.endDate));
      if (diff < bestDiff) { bestDiff = diff; best = row.label; }
    });
    // Simpler: compute month index into fc
    const mi = Math.round((end - fc0) / (1000 * 60 * 60 * 24 * 30.4));
    const clamped = Math.max(0, Math.min(fc.length - 1, mi));
    return fc[clamped] ? fc[clamped].label : null;
  }

  // Grants to show end lines for: all when viewing all, or just selected
  const grantsToMark = sel === "all" ? ag : ag.filter((g) => g.id === sel);

  // Build actuals running balance per grant
  const D = safe(data);
  const chartData = fc.map((row, idx) => {
    const r = { label: row.label };
    ag.forEach((g, gi) => {
      if (sel === "all" || sel === g.id) r["b"+gi] = row["b"+gi];
    });

    return r;
  });

  return (
    <div>
      <p className="text-xs text-gray-400 mb-2">{sel === "all" ? "All active grants — click a name to isolate" : "Click 'All grants' to zoom back out"}</p>
      <div className="flex gap-1 flex-wrap items-center mb-1 text-xs text-gray-400">
        <span className="inline-block w-6 border-t-2 border-dashed border-gray-400 mr-1" style={{verticalAlign:"middle"}}></span>
        Dashed vertical lines = grant end dates
      </div>
      <div className="flex gap-2 flex-wrap mb-3">
        <button onClick={() => setSel("all")} className={"px-3 py-1 rounded text-xs font-medium border " + (sel==="all" ? "bg-blue-700 text-white border-blue-700" : "bg-white text-gray-600 border-gray-300")}>All grants</button>
        {ag.map((g, gi) => (
          <button key={g.id} onClick={() => setSel(g.id)}
            className={"px-3 py-1 rounded text-xs font-medium border " + (sel===g.id ? "text-white" : "bg-white text-gray-600 border-gray-300")}
            style={sel===g.id ? { background: GC[gi%GC.length], borderColor: GC[gi%GC.length] } : {}}>
            {g.code}
          </button>
        ))}
      </div>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={chartData} margin={{ top:4, right:8, left:8, bottom:4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis dataKey="label" tick={{ fontSize:10 }} interval={5} />
          <YAxis tickFormatter={fk} tick={{ fontSize:10 }} width={52} />
          <Tooltip content={
            sel !== "all" && selIdx >= 0
              ? <PerGrantTooltip fc={fc} gi={selIdx} data={data} grantId={ag[selIdx] ? ag[selIdx].id : ""} />
              : <TT />
          } />
          <ReferenceLine y={0} stroke="#E24B4A" strokeDasharray="5 3" strokeWidth={1.5} />
          {sel === "all" && <Legend iconType="line" iconSize={10} wrapperStyle={{ fontSize:11 }} />}
          {/* Grant end date vertical lines — staggered to avoid overlap */}
          {grantsToMark
            .filter((g) => endLabel(g))
            .sort((a, b) => (a.endDate||"") > (b.endDate||"") ? 1 : -1)
            .map((g, idx) => {
              const lbl = endLabel(g);
              const color = GC[ag.indexOf(g) % GC.length];
              const offsets = [10, 28, 46, 64, 82];
              const offsetY = offsets[idx % offsets.length];
              return (
                <ReferenceLine
                  key={"end-"+g.id}
                  x={lbl}
                  stroke={color}
                  strokeDasharray="6 3"
                  strokeWidth={1.5}
                  label={{
                    value: sel === "all" ? g.code : g.code + " ends",
                    position: "insideTopRight",
                    fontSize: 9,
                    fill: color,
                    fontWeight: 500,
                    dy: offsetY,
                  }}
                />
              );
            })}
          {ag.map((g, gi) => {
            const key = "b" + gi;
            const show = sel === "all" || sel === g.id;
            if (!show) return null;
            return <Line key={g.id} type="monotone" dataKey={key} name={g.code} stroke={GC[gi%GC.length]} strokeWidth={sel===g.id?2.5:1.5} dot={false} connectNulls />;
          })}

        </LineChart>
      </ResponsiveContainer>
      {sel !== "all" && selIdx >= 0 && <GrantSummary g={ag[selIdx]} gi={selIdx} fc={fc} />}
    </div>
  );
}


// ── Scenario Panel ────────────────────────────────────────────────────────────
const SC_PERSON_BLANK = { id:"", name:"", role:"PhD Student", studentStatus:"Domestic", startDate:"", baseMonthly:"", grantId:"", fraction:"1", fellowshipId:"", notes:"" };

function ScenarioPanel({ data, fc, scenarioPeople, setScenarioPeople, scenarioLabel, setScenarioLabel }) {
  const D = safe(data);
  const [form, setForm] = useState(null);
  const [err, setErr] = useState(null);

  function saveScPerson() {
    if (!form.role || !form.startDate || !form.baseMonthly) return setErr({ t: "Role, start date and base monthly are required.", f: form });
    const entry = {...form, id: form.id || uid()};
    if (form.id && scenarioPeople.find((p) => p.id === form.id)) {
      setScenarioPeople(scenarioPeople.map((p) => p.id === form.id ? entry : p));
    } else {
      setScenarioPeople([...scenarioPeople, entry]);
    }
    setForm(null);
  }

  function removeScPerson(id) {
    setScenarioPeople(scenarioPeople.filter((p) => p.id !== id));
  }

  // Merge scenario people into data for forecast
  const scData = {
    ...safe(data),
    people: [
      ...safe(data).people,
      ...scenarioPeople.map((p) => ({
        ...p,
        active: true,
        benefits: ["Postdoc","Research Staff"].includes(p.role),
        benefitsRate: p.benefitsRate || 0.21,
        salaryHistory: [],
        allocations: p.grantId ? [{ grantId: p.grantId, fraction: +p.fraction || 1, from:"", to:"" }] : [],
      })),
    ],
  };
  const fcSc = forecast(scData);

  // Build combined chart data for overlay
  const chartData = fc.map((row, i) => ({
    ...row,
    scPortBal: fcSc[i] ? fcSc[i].portBal : null,
    scSpend:   fcSc[i] ? fcSc[i].tSpend : null,
  }));

  // Diff metrics
  const realEnd  = fc.length   ? fc[fc.length-1].portBal   : 0;
  const scEnd    = fcSc.length ? fcSc[fcSc.length-1].portBal : 0;
  const diff     = scEnd - realEnd;
  const realBurn = fc.length   ? Math.round(fc.reduce((s,r)=>s+r.tSpend,0)/fc.length)   : 0;
  const scBurn   = fcSc.length ? Math.round(fcSc.reduce((s,r)=>s+r.tSpend,0)/fcSc.length) : 0;

  function handlePrint() {
    window.print();
  }

  return (
    <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-4 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="text-sm font-medium text-amber-900">Scenario mode — back of envelope</div>
          <div className="text-xs text-amber-700 mt-0.5">Hypothetical people below are overlaid on real forecast. Nothing is saved.</div>
        </div>
        <div className="flex gap-2 items-center">
          <input
            type="text"
            value={scenarioLabel}
            onChange={(e) => setScenarioLabel(e.target.value)}
            placeholder="Label this scenario..."
            className="border border-amber-300 rounded-md px-3 py-1.5 text-xs bg-white w-48 focus:outline-none"
          />
          <button onClick={handlePrint}
            className="px-3 py-1.5 rounded-md text-xs font-medium bg-amber-700 text-white hover:bg-amber-800 no-print">
            Print
          </button>
          <button onClick={() => setScenarioPeople([])}
            className="px-3 py-1.5 rounded-md text-xs font-medium bg-white border border-amber-300 text-amber-700 hover:bg-amber-100 no-print">
            Clear all
          </button>
        </div>
      </div>

      {/* Comparison metrics */}
      <div id="scenario-print-area">
        {scenarioLabel && (
          <div className="text-sm font-medium text-amber-900 mb-2 print-only" style={{display:"none"}}>{scenarioLabel} — {new Date().toLocaleDateString()}</div>
        )}
        <div className="grid grid-cols-2 gap-3 mb-3" style={{gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))"}}>
          {[
            ["Real burn/mo",     f$(realBurn),  false],
            ["Scenario burn/mo", f$(scBurn),    scBurn > realBurn],
            ["Real balance (36mo)",     f$(realEnd), realEnd < 0],
            ["Scenario balance (36mo)", f$(scEnd),   scEnd < 0],
            ["Impact",          (diff >= 0 ? "+" : "") + f$(Math.round(diff)), diff < 0],
          ].map(([lbl, val, warn]) => (
            <div key={lbl} className={"rounded-lg p-3 text-center " + (warn ? "bg-red-50 border border-red-200" : "bg-white border border-amber-200")}>
              <div className="text-xs text-gray-400 mb-1">{lbl}</div>
              <div className={"text-sm font-medium " + (warn ? "text-red-600" : "text-gray-800")}>{val}</div>
            </div>
          ))}
        </div>

        {/* Overlay chart */}
        <div className="bg-white rounded-lg border border-amber-200 p-3">
          <div className="text-xs text-gray-500 mb-2">
            <span className="inline-block w-8 border-t-2 border-blue-500 mr-1" style={{verticalAlign:"middle"}}></span>Real portfolio &nbsp;
            <span className="inline-block w-8 border-t-2 border-dashed border-amber-500 mr-1" style={{verticalAlign:"middle"}}></span>Scenario
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={chartData} margin={{top:4,right:8,left:8,bottom:4}}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="label" tick={{fontSize:10}} interval={5} />
              <YAxis tickFormatter={fk} tick={{fontSize:10}} width={52} />
              <Tooltip content={<TT />} />
              <ReferenceLine y={0} stroke="#E24B4A" strokeDasharray="5 3" strokeWidth={1.5} />
              <Legend iconType="line" iconSize={10} wrapperStyle={{fontSize:11}} />
              <Line type="monotone" dataKey="portBal" name="Real" stroke="#185FA5" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="scPortBal" name="Scenario" stroke="#BA7517" strokeWidth={2} strokeDasharray="6 3" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Add hypothetical people */}
      <div className="no-print">
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs font-medium text-amber-900">Hypothetical people ({scenarioPeople.length})</div>
          <button onClick={() => setForm({...SC_PERSON_BLANK})}
            className="px-3 py-1 rounded text-xs font-medium bg-amber-700 text-white hover:bg-amber-800">
            + Add person
          </button>
        </div>

        {form && (
          <div className="bg-white border border-amber-300 rounded-lg p-3 mb-3">
            <div className="text-xs font-medium text-amber-800 mb-2">{form.id ? "Edit" : "New hypothetical person"}</div>
            <div className="grid gap-2 mb-3" style={{gridTemplateColumns:"repeat(auto-fill,minmax(160px,1fr))"}}>
              <div><label className="block text-xs text-gray-500 mb-1">Label (optional)</label>
                <input className="w-full border border-gray-300 rounded-md px-3 py-1.5 text-sm focus:outline-none" value={form.name} onChange={(e)=>setForm((f)=>({...f,name:e.target.value}))} placeholder="e.g. New postdoc"/></div>
              <div><label className="block text-xs text-gray-500 mb-1">Role</label>
                <select className="w-full border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white focus:outline-none" value={form.role} onChange={(e)=>setForm((f)=>({...f,role:e.target.value}))}>
                  {ROLES.map((r)=><option key={r}>{r}</option>)}
                </select></div>
              {["PhD Student","MSc Student"].includes(form.role) && (
                <div><label className="block text-xs text-gray-500 mb-1">Status</label>
                  <select className="w-full border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white focus:outline-none" value={form.studentStatus||"Domestic"} onChange={(e)=>setForm((f)=>({...f,studentStatus:e.target.value}))}>
                    <option>Domestic</option><option>International</option>
                  </select></div>
              )}
              <div><label className="block text-xs text-gray-500 mb-1">Start date *</label>
                <input type="date" className="w-full border border-gray-300 rounded-md px-3 py-1.5 text-sm focus:outline-none" value={form.startDate} onChange={(e)=>setForm((f)=>({...f,startDate:e.target.value}))}/></div>
              <div><label className="block text-xs text-gray-500 mb-1">Base monthly ($) *</label>
                <input type="number" className="w-full border border-gray-300 rounded-md px-3 py-1.5 text-sm focus:outline-none" value={form.baseMonthly} onChange={(e)=>setForm((f)=>({...f,baseMonthly:e.target.value}))}/></div>
              <div><label className="block text-xs text-gray-500 mb-1">Charge to grant</label>
                <select className="w-full border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white focus:outline-none" value={form.grantId} onChange={(e)=>setForm((f)=>({...f,grantId:e.target.value}))}>
                  <option value="">Select grant...</option>
                  {D.grants.filter((g)=>g.active).map((g)=><option key={g.id} value={g.id}>{g.code}</option>)}
                </select></div>
              <div><label className="block text-xs text-gray-500 mb-1">Fraction</label>
                <input type="number" min="0" max="1" step="0.1" className="w-full border border-gray-300 rounded-md px-3 py-1.5 text-sm focus:outline-none" value={form.fraction} onChange={(e)=>setForm((f)=>({...f,fraction:e.target.value}))}/></div>
            </div>
            <div className="flex gap-2">
              <FormError err={err} f={form} /><button onClick={saveScPerson} className="px-4 py-2 rounded-md text-sm font-medium bg-amber-700 text-white hover:bg-amber-800">Add to scenario</button>
              <button onClick={()=>setForm(null)} className="px-4 py-2 rounded-md text-sm font-medium bg-gray-100 text-gray-700 hover:bg-gray-200">Cancel</button>
            </div>
          </div>
        )}

        {scenarioPeople.length > 0 && (
          <div className="space-y-2">
            {scenarioPeople.map((p) => {
              const g = D.grants.find((g)=>g.id===p.grantId);
              const tui = getTuitionMonthly({...p, active:true}, new Date(), D.settings);
              const cost = +p.baseMonthly + tui;
              return (
                <div key={p.id} className="bg-white border border-amber-200 rounded-lg px-3 py-2 flex items-center justify-between gap-3">
                  <div className="text-xs">
                    <span className="font-medium text-gray-800">{p.name||p.role}</span>
                    <span className="text-gray-500 ml-2">{p.role}</span>
                    {["PhD Student","MSc Student"].includes(p.role) && <span className="text-amber-700 ml-1">({p.studentStatus||"Domestic"})</span>}
                    <span className="text-gray-500 ml-2">from {p.startDate}</span>
                    <span className="text-gray-500 ml-2">{f$(cost)}/mo{tui>0?" (incl. tuition)":""}</span>
                    {g && <span className="text-blue-600 ml-2">→ {g.code} ({(+p.fraction*100).toFixed(0)}%)</span>}
                  </div>
                  <div className="flex gap-1">
                    <button onClick={()=>setForm({...p})} className="text-xs text-blue-500 hover:text-blue-700 px-2">Edit</button>
                    <button onClick={()=>removeScPerson(p.id)} className="text-xs text-red-400 hover:text-red-600 px-2">x</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {scenarioPeople.length === 0 && !form && (
          <div className="text-center py-4 text-xs text-amber-600">No hypothetical people added yet. Click "+ Add person" to model hiring scenarios.</div>
        )}
      </div>
    </div>
  );
}

// What needs a decision soon, worked out from the forecast. Red means act now, amber means look at this.
//  - a grant whose balance goes below zero before it ends
//  - a grant ending within six months, with what would be left unspent
//  - a person with no grant assigned from some date in the next twelve months
//  - the portfolio as a whole going negative inside the forecast
function monthsFromStart(iso) {
  const a = new Date(FC0 + "T00:00:00Z"), b = new Date(iso + (iso.length === 7 ? "-01" : "") + "T00:00:00Z");
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
}
// Each active grant's balance at the end of last month, as the forecast has it: starting balance plus money in,
// minus salaries, research costs and IDC up to that date. It is the system's figure, not Workday's.
// Before the forecast's first month has ended, it is the starting balance.
function balanceNow(data, fc) {
  const D = safe(data);
  const ag = D.grants.filter((g) => g && g.active);
  const idx = monthsFromStart(localToday()) - 1;
  const out = { idx: idx, label: "Starting balance", note: "The forecast has not finished its first month, so this is the starting balance.", byId: {} };
  if (idx < 0) { ag.forEach((g) => { out.byId[g.id] = +g.totalAward || 0; }); return out; }
  const rows = fc && fc.length > idx ? fc : forecast(data, idx + 1);
  const end = addMo(FC0, idx + 1); end.setUTCDate(0);
  out.label = "Balance at " + end.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  out.note = "The system's balance at the end of last month (" + end.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }) + "): starting balance plus money in, minus salaries, research costs and IDC to that date. It is not Workday's figure.";
  ag.forEach((g, gi) => { const v = rows[idx] ? rows[idx]["b" + gi] : null; out.byId[g.id] = v == null ? null : v; });
  return out;
}
function monthName(idx) { return addMo(FC0, idx).toLocaleDateString("en-US", { year: "numeric", month: "short", timeZone: "UTC" }); }
function needsAttention(D, fc) {
  const out = [];
  if (!fc.length) return out;
  const todayIso = new Date().toISOString().slice(0, 10);
  const nowIdx = Math.max(0, Math.min(fc.length - 1, monthsFromStart(todayIso)));
  const ag = D.grants.filter((g) => g && g.active);
  ag.forEach((g, gi) => {
    const endIdx = g.endDate ? monthsFromStart(g.endDate) : null;
    const balNow = fc[nowIdx]["b" + gi] || 0;
    let negIdx = -1;
    for (let i = nowIdx; i < fc.length; i++) { if ((fc[i]["b" + gi] || 0) < 0) { negIdx = i; break; } }
    const mo = moLeft(g.endDate);
    if (balNow < 0) {
      out.push({ level: "red", when: nowIdx, tab: "grants", who: g.code, text: "is overspent by " + f$(-balNow) + " as of this month." });
    } else if (negIdx >= 0 && (endIdx === null || negIdx <= endIdx)) {
      const early = endIdx !== null ? endIdx - negIdx : null;
      out.push({ level: negIdx - nowIdx <= 6 ? "red" : "amber", when: negIdx, tab: "grants", who: g.code,
        text: "runs out of money in " + monthName(negIdx) + (early ? ", " + early + " month" + (early === 1 ? "" : "s") + " before it ends." : early === 0 ? ", the month it ends." : ".") });
    } else if (mo !== null && mo <= 6) {
      const at = endIdx !== null && endIdx >= 0 ? Math.min(endIdx, fc.length - 1) : null;
      const left = at !== null && endIdx < fc.length ? (fc[at]["b" + gi] || 0) : null;
      out.push({ level: mo <= 3 ? "red" : "amber", when: endIdx === null ? nowIdx : endIdx, tab: "grants", who: g.code,
        text: (mo <= 0 ? "ended in " + monthName(endIdx) + " and is still marked active" : "ends in " + mo + " month" + (mo === 1 ? "" : "s") + " (" + monthName(endIdx) + ")")
          + (left !== null && left >= 1 ? ", with " + f$(left) + " projected unspent." : ".") });
    }
  });
  D.people.forEach((p) => {
    if (!p || p.active === false) return;
    if (p.endDate && p.endDate < todayIso) return;
    const gap = firstUnallocatedDate(p);
    if (!gap) return;
    const gapIdx = monthsFromStart(gap);
    if (gapIdx - nowIdx > 12) return;
    out.push({ level: gapIdx - nowIdx <= 3 ? "red" : "amber", when: gapIdx, tab: "people", who: p.name,
      text: gapIdx <= nowIdx ? "has no grant assigned (since " + gap.slice(0, 7) + ")." : "has no grant assigned from " + monthName(gapIdx) + "." });
  });
  for (let i = nowIdx; i < fc.length; i++) {
    if ((fc[i].portBal || 0) < 0) { out.push({ level: i - nowIdx <= 12 ? "red" : "amber", when: i, tab: "grants", who: "The portfolio as a whole", text: "goes negative in " + monthName(i) + "." }); break; }
  }
  return out.sort((a, b) => (a.level === b.level ? a.when - b.when : a.level === "red" ? -1 : 1));
}
function NeedsAttention({ items, goTab }) {
  // The five most pressing show at once (red first, then soonest). The rest are one click away.
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 5);
  const reds = items.filter((x) => x.level === "red").length;
  return (
    <Card>
      <SH title={"Needs attention" + (items.length ? ": " + items.length + (reds ? ", " + reds + " to act on now" : "") : "")} />
      {items.length === 0 ? <div className="text-sm text-gray-600">Nothing needs attention right now: no grant runs out or ends within six months, and nobody has a funding gap in the next twelve.</div> : (
        <ul className="divide-y divide-gray-100">
          {shown.map((it, i) => (
            <li key={i} className="py-2 flex items-start gap-3">
              <span className={"mt-1.5 w-2.5 h-2.5 rounded-full flex-shrink-0 " + (it.level === "red" ? "bg-red-500" : "bg-amber-400")} title={it.level === "red" ? "Act now" : "Look at this"} />
              <span className="text-sm text-gray-800 flex-1"><span className="font-medium">{it.who}</span> {it.text}</span>
              {goTab && <button onClick={() => goTab(it.tab)} className="text-xs text-blue-700 hover:underline whitespace-nowrap">Open {it.tab === "people" ? "People" : "Grants"}</button>}
            </li>
          ))}
        </ul>
      )}
      {items.length > 5 && <button onClick={() => setAll(!all)} className="mt-2 text-xs text-blue-700 hover:underline">{all ? "Show the first 5 only" : "Show " + (items.length - 5) + " more"}</button>}
    </Card>
  );
}
function Dashboard({ data, fc, fcMonths, setFcMonths, goTab }) {
  const [tab, setTab] = useState("portfolio");
  const [scenarioOn, setScenarioOn] = useState(false);
  const [scenarioPeople, setScenarioPeople] = useState([]);
  const [scenarioLabel, setScenarioLabel] = useState("");
  const [excludedGrants, setExcludedGrants] = useState([]);

  function toggleExclude(id) {
    setExcludedGrants((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }
  const D = safe(data);
  const ag = D.grants.filter((g) => g && g.active);
  // Filter metrics by visible grants (respects excludedGrants toggle)
  const visibleAg = ag.filter((g) => !excludedGrants.includes(g.id));
  const totalAward = visibleAg.reduce((s, g) => s + (+g.totalAward || 0), 0);

  // Per-grant index lookup for visible grants
  const lastBal = fc.length
    ? Math.round(visibleAg.reduce((s, g) => {
        const gi = ag.indexOf(g);
        return s + (fc[fc.length-1]["b"+gi] || 0);
      }, 0))
    : 0;

  const avgPersonnel = fc.length ? Math.round(
    fc.reduce((s, r) => s + visibleAg.reduce((gs, g) => gs + (r["p"+ag.indexOf(g)] || 0), 0), 0) / fc.length
  ) : 0;
  const avgResearch = fc.length ? Math.round(
    fc.reduce((s, r) => s + visibleAg.reduce((gs, g) => gs + (r["r"+ag.indexOf(g)] || 0), 0), 0) / fc.length
  ) : 0;
  const avgIDC = fc.length ? Math.round(
    fc.reduce((s, r) => s + visibleAg.reduce((gs, g) => gs + (r["idc"+ag.indexOf(g)] || 0), 0), 0) / fc.length
  ) : 0;

  const biIdx = fc.findIndex((r) =>
    visibleAg.reduce((s, g) => s + (r["b"+ag.indexOf(g)] || 0), 0) < 0
  );
  const tabs = [["portfolio","Portfolio balance"],["pergrant","Per-grant"],["burn","Monthly burn"],["idc","IDC breakdown"],["cashflow","Cash flow"]];
  const attention = needsAttention(D, fc);
  const bn = balanceNow(data, fc);
  const endLabel = fc.length ? monthName(fc.length - 1) : "";
  // The month we are in, as a position in the forecast. Months before it are the plan for the past, not Workday actuals.
  const nowIdx = monthsFromStart(new Date().toISOString().slice(0, 10));
  const nowRow = nowIdx >= 0 && nowIdx < fc.length ? fc[nowIdx] : null;
  const sumNow = function (k) { return nowRow ? Math.round(visibleAg.reduce(function (t, g) { return t + (nowRow[k + ag.indexOf(g)] || 0); }, 0)) : null; };
  const thisMonth = function (k, rest) { const v = sumNow(k); return (v === null ? "" : "this month " + f$(v) + " · ") + rest; };
  const balNow = sumNow("b");
  let wdThrough = "";
  (D.wdImports || []).forEach(function (im) { Object.keys((im && im.months) || {}).forEach(function (key) { const ym = key.split("|")[1] || ""; if (ym > wdThrough) wdThrough = ym; }); });
  const wdThroughLabel = wdThrough ? new Date(wdThrough + "-01T00:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "short", timeZone: "UTC" }) : "";
  return (
    <div className="space-y-4">
      <NeedsAttention items={attention} goTab={goTab} />
      <div className="flex gap-3 flex-wrap items-start">
        <Metric label="Total portfolio" value={f$(totalAward)} sub={visibleAg.length + " of " + ag.length + " grant" + (ag.length!==1?"s":"") + (excludedGrants.length > 0 ? " shown" : "")} />
        <Metric label="Avg monthly personnel" value={f$(avgPersonnel)} sub={thisMonth("p", "salaries, benefits, tuition")} />
        <Metric label="Avg monthly research" value={f$(avgResearch)} sub={thisMonth("r", "non-personnel direct costs")} />
        <Metric label="Avg monthly IDC" value={f$(avgIDC)} sub={thisMonth("idc", "indirect costs charged")} />
        <Metric label={"Balance at " + fc.length + "mo"} value={f$(lastBal)} sub={(balNow === null ? "" : "from " + f$(balNow) + " this month · ") + "end of forecast, " + endLabel} warn={lastBal<0} />
        <div className="flex-shrink-0 pt-1 space-y-1">
          <div className="flex items-center gap-3 bg-white border border-gray-200 rounded-lg px-3 py-2">
            <span className="text-xs text-gray-500 whitespace-nowrap">Forecast</span>
            <input
              type="range" aria-label="Forecast length in months"
              min="6"
              max="60"
              step="6"
              value={fcMonths}
              onChange={(e) => setFcMonths(+e.target.value)}
              className="w-28"
            />
            <span className="text-xs font-medium text-blue-700 min-w-[32px]">{fcMonths}mo</span>
          </div>
          <button
            onClick={() => setScenarioOn((v) => !v)}
            className={"w-full px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors no-print " +
              (scenarioOn
                ? "bg-amber-600 text-white border-amber-600"
                : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50")}
          >
            {scenarioOn ? "Exit scenario mode" : "Scenario mode"}
          </button>
        </div>
      </div>
      <Card>
        <div className="flex gap-2 flex-wrap mb-4">
          {tabs.map(([k,l]) => (
            <button key={k} onClick={() => setTab(k)} className={"px-3 py-1.5 rounded-md text-xs font-medium " + (tab===k?"bg-blue-700 text-white":"bg-gray-100 text-gray-600 hover:bg-gray-200")}>{l}</button>
          ))}
        </div>
        <div className="text-xs text-gray-600 -mt-2 mb-3" data-actuals-note>
          {wdThroughLabel
            ? "Forecast from the plan in Grants, People and Research. Research costs are Workday actuals through " + wdThroughLabel + " for the months imported. Salaries always come from the plan."
            : "Forecast from the plan in Grants, People and Research. No Workday import yet, so no figure here is an actual."}
        </div>
        {tab==="portfolio" && (() => {
          // Build filtered chart data excluding unchecked grants
          // visibleAg defined above in Dashboard scope
          const filteredData = fc.map((row) => {
            const filteredBal = ag.reduce((s, g, gi) => {
              if (excludedGrants.includes(g.id)) return s;
              return s + (row["b"+gi] || 0);
            }, 0);
            return { ...row, filteredPortBal: Math.round(filteredBal) };
          });
          const filteredBankrupt = filteredData.findIndex((r) => r.filteredPortBal < 0);
          return (
            <div>
              {/* Grant filter toggles */}
              <div className="flex gap-2 flex-wrap mb-3 items-center">
                <span className="text-xs text-gray-400">Include:</span>
                {ag.map((g, gi) => {
                  const excluded = excludedGrants.includes(g.id);
                  return (
                    <button key={g.id} onClick={() => toggleExclude(g.id)}
                      className={"px-3 py-1 rounded text-xs font-medium border transition-colors " +
                        (excluded
                          ? "bg-white text-gray-400 border-gray-200 line-through"
                          : "text-white border-transparent")}
                      style={excluded ? {} : { background: GC[gi%GC.length], borderColor: GC[gi%GC.length] }}>
                      {g.code}
                    </button>
                  );
                })}
                {excludedGrants.length > 0 && (
                  <button onClick={() => setExcludedGrants([])}
                    className="text-xs text-blue-500 hover:text-blue-700 ml-1">
                    Show all
                  </button>
                )}
                {excludedGrants.length > 0 && (
                  <span className="text-xs text-amber-600 ml-1">
                    Portfolio without {excludedGrants.map((id) => ag.find((g) => g.id===id)?.code).filter(Boolean).join(", ")}
                  </span>
                )}
              </div>
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={filteredData} margin={{ top:4, right:8, left:8, bottom:4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="label" tick={{ fontSize:10 }} interval={5} />
                  <YAxis tickFormatter={fk} tick={{ fontSize:10 }} width={52} />
                  <Tooltip content={<TT />} />
                  <ReferenceLine y={0} stroke="#E24B4A" strokeDasharray="5 3" strokeWidth={1.5} />
                  {nowIdx > 0 && nowRow && (
                    <ReferenceLine x={nowRow.label} stroke="#4b5563" strokeDasharray="2 3" strokeWidth={1}
                      label={{ value: "Today", position: "insideTopRight", fontSize: 10, fill: "#4b5563" }} />
                  )}
                  {filteredBankrupt > 0 && (
                    <ReferenceLine x={filteredData[filteredBankrupt]?.label}
                      stroke="#E24B4A" strokeWidth={2}
                      label={{ value: "Zero", position: "insideTopLeft", fontSize: 9, fill: "#E24B4A" }} />
                  )}
                  {(() => {
                    const withEnd = visibleAg
                      .map((g) => ({ g, gi: ag.indexOf(g) }))
                      .filter(({ g }) => g.endDate)
                      .sort((a, b) => a.g.endDate > b.g.endDate ? 1 : -1);
                    const fc0 = new Date(FC0 + "T00:00:00Z");
                    const offsets = [10, 28, 46, 64, 82];
                    return withEnd.map(({ g, gi }, idx) => {
                      const end = new Date(g.endDate + "T00:00:00Z");
                      const mi = Math.round((end - fc0) / (1000 * 60 * 60 * 24 * 30.4));
                      const clamped = Math.max(0, Math.min(fc.length - 1, mi));
                      const lbl = fc[clamped] ? fc[clamped].label : null;
                      if (!lbl) return null;
                      return (
                        <ReferenceLine key={"pend-"+g.id} x={lbl}
                          stroke={GC[gi%GC.length]} strokeDasharray="6 3" strokeWidth={1.5}
                          label={{ value: g.code, position: "insideTopRight", fontSize: 9,
                            fill: GC[gi%GC.length], fontWeight: 500, dy: offsets[idx%offsets.length] }} />
                      );
                    });
                  })()}
                  <Area type="monotone" dataKey="filteredPortBal" name="Portfolio balance" stroke="#185FA5" fill="#E6F1FB" strokeWidth={2} dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          );
        })()}
        {tab==="pergrant" && <PerGrantChart ag={ag} fc={fc} data={data} />}
        {tab==="burn" && (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={fc} margin={{ top:4, right:8, left:8, bottom:4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="label" tick={{ fontSize:10 }} interval={5} />
              <YAxis tickFormatter={fk} tick={{ fontSize:10 }} width={52} />
              <Tooltip content={<TT />} />
              <Legend iconSize={10} wrapperStyle={{ fontSize:11 }} />
              {ag.map((g,gi) => <Bar key={g.id} dataKey={"sp"+gi} name={g.code} stackId="spend" fill={GC[gi%GC.length]} />)}
              <Bar dataKey="tI" name="Inflows" fill="#5DCAA5" />
            </BarChart>
          </ResponsiveContainer>
        )}
        {tab==="idc" && (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={fc} margin={{ top:4, right:8, left:8, bottom:4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="label" tick={{ fontSize:10 }} interval={5} />
              <YAxis tickFormatter={fk} tick={{ fontSize:10 }} width={52} />
              <Tooltip content={<TT />} />
              <Legend iconSize={10} wrapperStyle={{ fontSize:11 }} />
              {ag.map((g,gi) => <Bar key={g.id} dataKey={"idc"+gi} name={g.code+" IDC"} stackId="idc" fill={GC[gi%GC.length]} opacity={0.7} />)}
            </BarChart>
          </ResponsiveContainer>
        )}
        {tab==="cashflow" && (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={fc} margin={{ top:4, right:8, left:8, bottom:4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="label" tick={{ fontSize:10 }} interval={5} />
              <YAxis tickFormatter={fk} tick={{ fontSize:10 }} width={52} />
              <Tooltip content={<TT />} />
              <ReferenceLine y={0} stroke="#E24B4A" strokeDasharray="5 3" />
              <Bar dataKey="net" name="Net monthly" shape={(props) => { const {x,y,width,height,value}=props; return <rect x={x} y={value>=0?y:y+height} width={width} height={Math.abs(height)} fill={value>=0?"#5DCAA5":"#F09595"} rx={1} />; }} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Card>
      <Card>
        <SH title="Grant status" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums" style={{ minWidth:680 }}>
            <thead>
              <tr className="text-xs text-gray-500 uppercase tracking-wide border-b border-gray-200">
                <th className="py-2 pr-2 text-left font-medium">Grant</th>
                <th className="py-2 pr-6 text-right font-medium" title={bn.note}>{bn.label}</th>
                <th className="py-2 pr-2 text-left font-medium">IDC</th>
                <th className="py-2 pr-6 text-right font-medium">{"Balance at " + fc.length + "mo"}</th>
                <th className="py-2 pr-2 text-left font-medium">Months left</th>
                <th className="py-2 pr-2 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {D.grants.slice().sort(byExpiry).map((g, gi) => {
                const aIdx = ag.indexOf(g);
                const bal = aIdx >= 0 && fc.length ? fc[fc.length-1]["b"+aIdx] : null;
                const mo = moLeft(g.endDate);
                const st = !g.active?"inactive":mo!==null&&mo<=3?"expiring":bal!==null&&bal<0?"depleted":bal!==null&&bal/(+g.totalAward||1)<0.1?"low":"active";
                const sc = { active:"bg-gray-100 text-gray-700", inactive:"bg-gray-100 text-gray-600", expiring:"bg-red-50 text-red-700", depleted:"bg-red-50 text-red-700", low:"bg-amber-50 text-amber-800" };
                return (
                  <tr key={g.id} className={"border-b border-gray-50 " + (!g.active?"opacity-50":"")}>
                    <td className="py-2 pr-2"><div className="font-medium text-gray-900">{g.code}</div><div className="text-xs text-gray-500">{[g.funder, g.type].filter(Boolean).join(" · ")}</div></td>
                    <td className={"py-2 pr-6 text-right " + (bn.byId[g.id] != null && bn.byId[g.id] < 0 ? "text-red-600" : "")}>{bn.byId[g.id] == null ? "—" : f$(bn.byId[g.id])}</td>
                    <td className="py-2 pr-2">{g.idcExempt ? "Exempt" : fp(g.idcRate)}</td>
                    <td className={"py-2 pr-6 text-right font-medium " + (bal!==null&&bal<0?"text-red-600":"text-gray-900")}>{bal!==null?f$(bal):"—"}</td>
                    <td className={"py-2 pr-2 " + (g.active&&mo!==null&&mo<=6?"text-red-600 font-medium":"text-gray-700")}>{mo===null ? "—" : mo<=0 ? "ended" : mo}</td>
                    <td className="py-2">
                      <span className={"inline-block px-2 py-0.5 rounded text-xs font-medium " + sc[st]}>{st}</span>
                      {(() => {
                        const caps = g.caps || {};
                        const spend = computeGrantSpend(data, g.id, fc);
                        if (!spend) return null;
                        const warnings = [];
                        if (caps.personnel && spend.personnel > +caps.personnel) warnings.push("Personnel over cap");
                        if (caps.research  && spend.research  > +caps.research)  warnings.push("Research over cap");
                        if (caps.travel    && spend.travel    > +caps.travel)     warnings.push("Travel over cap");
                        if (caps.total     && spend.total     > +caps.total)      warnings.push("Total over cap");
                        if (!warnings.length) return null;
                        return <div className="mt-1">{warnings.map((w,i) => <span key={i} className="inline-block mr-1 px-1.5 py-0.5 bg-red-100 text-red-700 rounded text-xs">{w}</span>)}</div>;
                      })()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      {scenarioOn && (
        <ScenarioPanel
          data={data}
          fc={fc}
          scenarioPeople={scenarioPeople}
          setScenarioPeople={setScenarioPeople}
          scenarioLabel={scenarioLabel}
          setScenarioLabel={setScenarioLabel}
        />
      )}
    </div>
  );
}

// ── Grants ───────────────────────────────────────────────────────────────────
// ── Fiscal year breakdown helper (Apr–Mar) ───────────────────────────────────
function getFYBreakdown(data, grantId, fc) {
  const D = safe(data);
  const g = D.grants.find((g) => g.id === grantId);
  if (!g || !fc.length) return [];
  const gi = D.grants.filter((g) => g.active).findIndex((g) => g.id === grantId);
  if (gi < 0) return [];

  // Group fc rows into fiscal years (Apr = month 3 in JS, 0-indexed)
  const fyMap = {};
  fc.forEach((row) => {
    // Parse label back to date via FC0 offset
    const idx = fc.indexOf(row);
    const md = addMo(FC0, idx);
    const month = md.getUTCMonth(); // 0-indexed
    const year  = md.getUTCFullYear();
    // FY starts April (month 3) — FY2026 = Apr 2025 – Mar 2026
    const fyYear = month >= 3 ? year + 1 : year;
    const fyKey  = "FY" + fyYear;
    if (!fyMap[fyKey]) fyMap[fyKey] = { fy: fyKey, personnel: 0, research: 0, idc: 0, inflows: 0 };
    fyMap[fyKey].personnel += row["p"+gi]   || 0;
    fyMap[fyKey].research  += row["r"+gi]   || 0;
    fyMap[fyKey].idc       += row["idc"+gi] || 0;
    fyMap[fyKey].inflows   += row.tI > 0 ? (
      D.inflows.filter((i) => {
        if (i.grantId !== grantId || !i.date) return false;
        const id = new Date(i.date + "T00:00:00Z");
        return id.getUTCFullYear() === md.getUTCFullYear() && id.getUTCMonth() === md.getUTCMonth();
      }).reduce((s, i) => s + (+i.amount || 0), 0)
    ) : 0;
  });

  // Research by category per FY
  const cats = {};
  D.research.filter((r) => r.grantId === grantId).forEach((r) => {
    fc.forEach((row, idx) => {
      const md = addMo(FC0, idx);
      if (r.from && md < new Date(r.from + "-01T00:00:00Z")) return;
      if (r.to   && md > new Date(r.to   + "-01T00:00:00Z")) return;
      const month = md.getUTCMonth();
      const year  = md.getUTCFullYear();
      const fyYear = month >= 3 ? year + 1 : year;
      const fyKey  = "FY" + fyYear;
      if (!cats[fyKey]) cats[fyKey] = {};
      if (!cats[fyKey][r.category]) cats[fyKey][r.category] = 0;
      const base = (+r.monthlyBase || 0) * Math.pow(1 + (+r.escalation || 0), Math.floor(Math.max(0, yrs(g.startDate || FC0, md))));
      cats[fyKey][r.category] += base;
    });
  });

  // Personnel by person per FY
  const people = {};
  D.people.forEach((p) => {
    const allocs = (p.allocations || []).filter((a) => a.grantId === grantId);
    if (!allocs.length) return;
    fc.forEach((row, idx) => {
      const md = addMo(FC0, idx);
      if (!active(p, md)) return;
      const payFrac = payRunFrac(null, p, md, grantId, p.allocations || []);
      if (!payFrac) return;
      const history = Array.isArray(p.salaryHistory) ? p.salaryHistory : [];
      const activeRate = history.find((h) => {
        if (!h || !h.base) return false;
        if (h.from && md < new Date(h.from + "T00:00:00Z")) return false;
        if (h.to   && md > new Date(h.to   + "T00:00:00Z")) return false;
        return true;
      });
      const base = activeRate ? (+activeRate.base || 0) : (+p.baseMonthly || 0);
      const isStudent = ["PhD Student","MSc Student"].includes(p.role);
      const isPostdoc = p.role === "Postdoc";
      const benRate   = +p.benefitsRate || 0.21;
      const tuition   = getTuitionMonthly(p, md, D.settings);
      const felOff    = getFellowshipOffset(p, md, D.fellowships || []);
      const grantStipend = Math.max(0, base - felOff.stipend);
      const grantTuition = felOff.coversTuition ? Math.max(0, tuition - felOff.tuitionAmount) : tuition;
      const cost = isStudent ? (grantStipend + grantTuition) : base * (p.benefits ? 1 + benRate : 1);
      const month = md.getUTCMonth();
      const year  = md.getUTCFullYear();
      const fyYear = month >= 3 ? year + 1 : year;
      const fyKey  = "FY" + fyYear;
      if (!people[fyKey]) people[fyKey] = {};
      if (!people[fyKey][p.name||p.role]) people[fyKey][p.name||p.role] = 0;
      people[fyKey][p.name||p.role] += cost * payFrac;
    });
  });

  // Build actuals per FY
  const actualsMap = {};
  (D.actuals || []).filter((a) => a.grantId === grantId).forEach((a) => {
    if (!a.month) return;
    const d = new Date(a.month + "-01T00:00:00Z");
    const month = d.getUTCMonth();
    const year  = d.getUTCFullYear();
    const fyYear = month >= 3 ? year + 1 : year;
    const fyKey  = "FY" + fyYear;
    if (!actualsMap[fyKey]) actualsMap[fyKey] = 0;
    actualsMap[fyKey] += +a.amount || 0;
  });

  return Object.values(fyMap).map((fy) => {
    const actualTotal = actualsMap[fy.fy] ? Math.round(actualsMap[fy.fy]) : null;
    const forecastTotal = Math.round(fy.personnel + fy.research + fy.idc);
    return {
      ...fy,
      personnel:    Math.round(fy.personnel),
      research:     Math.round(fy.research),
      idc:          Math.round(fy.idc),
      inflows:      Math.round(fy.inflows),
      total:        forecastTotal,
      net:          Math.round(fy.inflows - fy.personnel - fy.research - fy.idc),
      actualTotal,
      variance:     actualTotal !== null ? actualTotal - forecastTotal : null,
      cats:         cats[fy.fy] || {},
      people:       people[fy.fy] || {},
    };
  });
}

// ── Actuals vs Forecast Panel ────────────────────────────────────────────────
function ActualsPanel({ grantId, data, fc, setData, onClose }) {
  const D = safe(data);
  const g = D.grants.find((gr) => gr.id === grantId);
  if (!g) { console.log("ActualsPanel: grant not found for id", grantId, "grants:", D.grants.map(g=>g.id)); return null; }

  const months = [];
  const today = new Date();
  for (let i = -11; i <= 2; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
    months.push(d.toISOString().slice(0, 7));
  }

  const ag = D.grants.filter((gr) => gr.active !== false);
  const gi = ag.findIndex((gr) => gr.id === grantId);
  const fc0 = new Date(FC0 + "T00:00:00Z");
  const todayStr = today.toISOString().slice(0, 7);

  function saveActual(month, amount) {
    setData((prev) => {
      const s = safe(prev);
      const others = (s.actuals || []).filter((a) => !(a.grantId === grantId && a.month === month));
      if (amount !== "" && amount !== null) {
        s.actuals = [...others, { grantId, month, amount: +amount }];
      } else {
        s.actuals = others;
      }
      return s;
    });
  }

  function saveNote(month, notes) {
    setData((prev) => {
      const s = safe(prev);
      const idx = (s.actuals || []).findIndex((a) => a.grantId === grantId && a.month === month);
      if (idx >= 0) {
        s.actuals = s.actuals.map((a, i) => i === idx ? {...a, notes} : a);
      }
      return s;
    });
  }

  return (
    <div className="mt-4 border border-gray-200 rounded-lg overflow-hidden">
      <div className="bg-gray-100 text-gray-900 px-4 py-2 border-b border-gray-200 flex items-center justify-between">
        <div>
          <span className="text-sm font-medium">{g.code}: actuals and forecast</span>
          <span className="text-xs text-gray-600 ml-3">Enter total spend per month from Workday</span>
        </div>
        <button onClick={onClose} className="text-gray-700 bg-white hover:bg-gray-50 text-xs px-2 py-0.5 border border-gray-300 rounded">Close</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-xs text-gray-500 uppercase tracking-wide border-b border-gray-200 bg-gray-50">
              <th className="py-2 px-3 text-left font-medium">Month</th>
              <th className="py-2 px-3 text-left font-medium">Actual spend (Workday)</th>
              <th className="py-2 px-3 text-left font-medium">Forecast spend</th>
              <th className="py-2 px-3 text-left font-medium">Variance</th>
              <th className="py-2 px-3 text-left font-medium">Notes</th>
            </tr>
          </thead>
          <tbody>
            {months.map((month) => {
              const existing = (D.actuals || []).find((a) => a.grantId === grantId && a.month === month);
              const actualAmt = existing ? +existing.amount : null;
              const monthIdx = Math.round((new Date(month + "-01T00:00:00Z") - fc0) / (1000*60*60*24*30.4));
              const fcRow = fc[monthIdx];
              const fcSpend = (fcRow && gi >= 0) ? ((fcRow["p"+gi]||0) + (fcRow["r"+gi]||0) + (fcRow["idc"+gi]||0)) : null;
              const variance = (actualAmt !== null && fcSpend !== null) ? actualAmt - fcSpend : null;
              const isFuture = month > todayStr;
              return (
                <tr key={month} className={"border-b border-gray-50 " + (isFuture ? "opacity-40" : "")}>
                  <td className="py-2 px-3 font-medium text-gray-700">{month}</td>
                  <td className="py-2 px-3">
                    {!isFuture && (
                      <input type="number"
                        className="border border-gray-200 rounded px-2 py-1 text-sm w-32 focus:outline-none focus:border-green-400"
                        placeholder="Enter amount"
                        defaultValue={actualAmt !== null ? actualAmt : ""}
                        onBlur={(e) => saveActual(month, e.target.value)}
                      />
                    )}
                  </td>
                  <td className="py-2 px-3 text-gray-600">{fcSpend !== null ? f$(Math.round(fcSpend)) : "—"}</td>
                  <td className="py-2 px-3">
                    {variance !== null ? (
                      <span className={"font-medium " + (Math.abs(variance) < 200 ? "text-green-600" : variance > 0 ? "text-red-600" : "text-amber-600")}>
                        {variance > 0 ? "+" : ""}{f$(Math.round(variance))}
                      </span>
                    ) : "—"}
                  </td>
                  <td className="py-2 px-3">
                    {!isFuture && (
                      <input type="text"
                        className="border border-gray-200 rounded px-2 py-1 text-xs w-40 focus:outline-none"
                        placeholder="Optional note"
                        defaultValue={existing?.notes || ""}
                        onBlur={(e) => saveNote(month, e.target.value)}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Help>
        Variance = Actual minus Forecast. Green = within $200. Red = over forecast. Amber = under forecast. Small variances are normal (payroll timing, rounding).
      </Help>
    </div>
  );
}

function Grants({ data, setData, fc, onImportRpb }) {
  const D = safe(data);
  const [form, setForm] = useState(null);
  const [err, setErr] = useState(null);
  const [infForm, setInfForm] = useState(null);
  const [expandedGrant, setExpandedGrant] = useState(null);
  const [gq, setGq] = useState("");
  const gsort = useSort();
  const bn = useMemo(() => balanceNow(data, fc || []), [data, fc]);
  const [expandedFYSection, setExpandedFYSection] = useState({});
  const [actualsGrant, setActualsGrant] = useState(null); // {fyKey: "personnel"|"research"|null}
  const BG = { code:"",funder:"",fullName:"",type:"Operating",startDate:"",endDate:"",totalAward:"",idcRate:0.25,idcExempt:false,notes:"" };

  function saveGrant() {
    if (!form.code||!form.startDate||!form.totalAward) return setErr({ t: "Grant code, start date and total award are required.", f: form });
    if (form.id) {
      setData(function(prev) { var s=safe(prev); s.grants=s.grants.map(function(g){return g.id===form.id?form:g;}); return s; });
    } else {
      setData(function(prev) { var s=safe(prev); s.grants=[...s.grants,{...form,id:uid(),active:true}]; return s; });
    }
    setForm(null);
  }
  function saveInflow() {
    if (!infForm.grantId||!infForm.date||!infForm.amount) return setErr({ t: "Grant, date and amount are required.", f: infForm });
    if (infForm.id) {
      setData(function(prev) { var s=safe(prev); s.inflows=s.inflows.map(function(i){return i.id===infForm.id?infForm:i;}); return s; });
    } else {
      setData(function(prev) { var s=safe(prev); s.inflows=[...s.inflows,{...infForm,id:uid()}]; return s; });
    }
    setInfForm(null);
  }
  function toggleGrant(id) {
    setData(function(prev) {
      var s = safe(prev);
      s.grants = s.grants.map(function(g) { return g.id===id ? {...g,active:!g.active} : g; });
      return s;
    });
  }
  function deleteGrant(id) {
    setData(function(prev) {
      var s = safe(prev);
      s.grants = s.grants.filter(function(g) { return g.id !== id; });
      s.inflows = s.inflows.filter(function(i) { return i.grantId !== id; });
      s.research = s.research.filter(function(r) { return r.grantId !== id; });
      return s;
    });
  }
  function deleteInflow(id) {
    setData(function(prev) { var s=safe(prev); s.inflows=s.inflows.filter(function(i){return i.id!==id;}); return s; });
  }

  return (
    <div className="space-y-4">
      <Card>
        <SH title="Grants registry" action={<div className="flex gap-2">{onImportRpb && <Btn onClick={onImportRpb} v="secondary">Import RPB</Btn>}<Btn onClick={() => setForm({...BG})}>+ Add grant</Btn></div>} />
        {expandedGrant && (() => {
          const g = D.grants.find((g) => g.id === expandedGrant);
          if (!g) return null;
          const fyRows = getFYBreakdown(data, expandedGrant, fc || []);
          return (
            <div className="mb-4 border border-gray-200 rounded-lg overflow-hidden">
              <div className="bg-gray-100 text-gray-900 px-4 py-2 border-b border-gray-200 flex items-center justify-between">
                <span className="text-sm font-medium">{g.code}: FY breakdown (April to March) · starting balance {f$(g.totalAward)} at {FC0.slice(0, 7)}</span>
                <button onClick={() => { setExpandedGrant(null); setExpandedFYSection({}); }} className="text-gray-700 bg-white hover:bg-gray-50 text-xs px-2 py-0.5 border border-gray-300 rounded">Close</button>
              </div>
              {fyRows.length === 0 && <div className="p-4 text-xs text-gray-400">No forecast data available.</div>}
              {fyRows.map((fy) => (
                <div key={fy.fy} className="border-b border-gray-100 last:border-0">
                  <div className="flex gap-2 flex-wrap items-center px-4 py-2 bg-gray-50">
                    <span className="text-xs font-medium text-gray-800 w-16">{fy.fy}</span>
                    <button onClick={() => setExpandedFYSection((prev) => ({...prev, [expandedGrant+fy.fy]: prev[expandedGrant+fy.fy]==="personnel"?null:"personnel"}))}
                      className={"text-xs px-2 py-1 rounded border " + (expandedFYSection[expandedGrant+fy.fy]==="personnel" ? "bg-blue-700 text-white border-blue-700" : "bg-white text-gray-700 border-gray-300")}>
                      Personnel {f$(fy.personnel)}
                    </button>
                    <button onClick={() => setExpandedFYSection((prev) => ({...prev, [expandedGrant+fy.fy]: prev[expandedGrant+fy.fy]==="research"?null:"research"}))}
                      className={"text-xs px-2 py-1 rounded border " + (expandedFYSection[expandedGrant+fy.fy]==="research" ? "bg-blue-700 text-white border-blue-700" : "bg-white text-gray-700 border-gray-300")}>
                      Research {f$(fy.research)}
                    </button>
                    <span className="text-xs text-gray-500">IDC {f$(fy.idc)}</span>
                    <span className="text-xs font-medium text-gray-800">Forecast {f$(fy.total)}</span>
                    <span className="text-xs text-gray-700">Inflows {f$(fy.inflows)}</span>
                    <span className={"text-xs font-medium " + (fy.net>=0?"text-gray-800":"text-red-600")}>Net {fy.net>=0?"+":""}{f$(fy.net)}</span>
                    {fy.actualTotal !== null && (
                      <span className="text-xs text-gray-400 mx-1">|</span>
                    )}
                    {fy.actualTotal !== null && (
                      <span className="text-xs font-medium text-gray-700">Actual {f$(fy.actualTotal)}</span>
                    )}
                    {fy.variance !== null && (
                      <span className={"text-xs font-medium px-1.5 py-0.5 rounded " + (Math.abs(fy.variance) < 500 ? "bg-gray-100 text-gray-700" : fy.variance > 0 ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700")}>
                        {fy.variance > 0 ? "+" : ""}{f$(fy.variance)} vs forecast
                      </span>
                    )}
                  </div>
                  {expandedFYSection[expandedGrant+fy.fy] === "personnel" && (
                    <div className="px-6 py-2 bg-white">
                      {Object.entries(fy.people).sort((a,b)=>b[1]-a[1]).map(([name,cost]) => (
                        <div key={name} className="flex justify-between py-1 border-b border-gray-50 text-xs">
                          <span className="text-blue-700">&#8627; {name}</span>
                          <span className="font-medium text-gray-800">{f$(Math.round(cost))}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {expandedFYSection[expandedGrant+fy.fy] === "research" && (
                    <div className="px-6 py-2 bg-white">
                      {Object.entries(fy.cats).sort((a,b)=>b[1]-a[1]).map(([cat,cost]) => (
                        <div key={cat} className="flex justify-between py-1 border-b border-gray-50 text-xs">
                          <span className="text-green-700">&#8627; {cat}</span>
                          <span className="font-medium text-green-800">{f$(Math.round(cost))}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          );
        })()}
        {form && (
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 mb-4">
            <div className="font-medium text-gray-800 mb-3 text-sm">{form.id?"Edit grant":"New grant"}</div>
            <div className="grid gap-3 mb-3" style={{ gridTemplateColumns:"repeat(auto-fill,minmax(185px,1fr))" }}>
              <FL label="Grant ID *"><Inp value={form.code} onChange={(e) => setForm((f) => ({...f,code:e.target.value}))} placeholder="e.g. CIHR-2025" /></FL>
              <FL label="Funder *"><Inp value={form.funder} onChange={(e) => setForm((f) => ({...f,funder:e.target.value}))} /></FL>
              <FL label="Full name"><Inp value={form.fullName} onChange={(e) => setForm((f) => ({...f,fullName:e.target.value}))} /></FL>
              <FL label="Type"><Sel value={form.type} onChange={(e) => setForm((f) => ({...f,type:e.target.value}))}>{["Operating","Capital","Industry","Fellowship"].map((t) => <option key={t}>{t}</option>)}</Sel></FL>
              <FL label="Start date *"><Inp type="date" value={form.startDate} onChange={(e) => setForm((f) => ({...f,startDate:e.target.value}))} /></FL>
              <FL label="End date *"><Inp type="date" value={form.endDate} onChange={(e) => setForm((f) => ({...f,endDate:e.target.value}))} /></FL>
              <FL label="Current balance ($) — amount available as of forecast start *"><Inp type="number" value={form.totalAward} onChange={(e) => setForm((f) => ({...f,totalAward:e.target.value}))} /></FL>
              <FL label="IDC rate (0.25 = 25%)"><Inp type="number" step="0.01" min="0" max="1" value={form.idcRate} onChange={(e) => setForm((f) => ({...f,idcRate:+e.target.value}))} disabled={form.idcExempt} className={form.idcExempt?"bg-gray-100":""} /></FL>
              <FL label="IDC exempt?">
                <label className="flex items-center gap-2 cursor-pointer mt-1">
                  <input type="checkbox" checked={form.idcExempt} onChange={(e) => setForm((f) => ({...f,idcExempt:e.target.checked}))} className="w-4 h-4 accent-blue-600" />
                  <span className="text-sm text-gray-700">Exempt from IDC</span>
                </label>
              </FL>
              <FL label="Notes"><Inp value={form.notes} onChange={(e) => setForm((f) => ({...f,notes:e.target.value}))} /></FL>
            </div>
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 mb-3">
              <div className="text-xs font-medium text-yellow-800 mb-2">Budget caps (optional) — leave blank for no limit</div>
              <div className="grid gap-3" style={{gridTemplateColumns:"repeat(auto-fill,minmax(160px,1fr))"}}>
                <FL label="Max personnel ($)"><Inp type="number" value={(form.caps||{}).personnel||""} onChange={(e) => setForm((f) => ({...f,caps:{...(f.caps||{}),personnel:e.target.value}}))} placeholder="e.g. 300000"/></FL>
                <FL label="Max research/consumables ($)"><Inp type="number" value={(form.caps||{}).research||""} onChange={(e) => setForm((f) => ({...f,caps:{...(f.caps||{}),research:e.target.value}}))} placeholder="e.g. 80000"/></FL>
                <FL label="Max travel ($)"><Inp type="number" value={(form.caps||{}).travel||""} onChange={(e) => setForm((f) => ({...f,caps:{...(f.caps||{}),travel:e.target.value}}))} placeholder="e.g. 15000"/></FL>
                <FL label="Max total direct ($)"><Inp type="number" value={(form.caps||{}).total||""} onChange={(e) => setForm((f) => ({...f,caps:{...(f.caps||{}),total:e.target.value}}))} placeholder="e.g. 450000"/></FL>
              </div>
            </div>
            <FormError err={err} f={form} /><div className="flex gap-2"><Btn onClick={saveGrant}>Save</Btn><Btn onClick={() => setForm(null)} v="secondary">Cancel</Btn></div>
          </div>
        )}
        <SearchBox value={gq} onChange={setGq} placeholder="Search grants or funders" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead><tr className="text-xs text-gray-500 border-b border-gray-200">
              <PlainTh label="ACTIVE" title="Only active grants are counted in the forecast and the portfolio total." />
              <SortTh label="Grant" k="code" sort={gsort} />
              <SortTh label="Dates" k="end" sort={gsort} title="Sort by end date" />
              <SortTh label={bn.label} k="now" sort={gsort} right title={bn.note} />
              <PlainTh label="PLANNED INFLOWS" title="All inflows and installments entered below for this grant, past and future." />
              <PlainTh label="IDC" title="Indirect costs: the rate the institution charges on eligible direct costs. Exempt means none is charged." />
              <th></th>
            </tr></thead>
            <tbody>
              {gsort.apply(D.grants.filter((g) => { const t = gq.trim().toLowerCase(); return !t || (g.code + " " + (g.funder || "") + " " + (g.type || "") + " " + (g.notes || "")).toLowerCase().includes(t); }),
                { code: (g) => String(g.code || "").toLowerCase(), end: (g) => g.endDate || "9999", now: (g) => (bn.byId[g.id] == null ? -Infinity : bn.byId[g.id]) }, byExpiry).map((g) => (
                <tr key={g.id} className={"border-b border-gray-50 " + (!g.active?"opacity-50":"")}>
                  <td className="py-2 pr-3">
                    <button onClick={() => toggleGrant(g.id)} className={"px-2 py-0.5 rounded text-xs font-medium " + (g.active?"bg-green-100 text-green-800":"bg-gray-100 text-gray-500")}>{g.active?"YES":"NO"}</button>
                  </td>
                  <td className="py-2 pr-3" title={g.notes || undefined}>
                    <div className="font-medium text-gray-900">{g.code}</div>
                    <div className="text-xs text-gray-500">{[g.funder, g.type].filter(Boolean).join(" · ")}</div>
                    {g.notes && <div className="text-xs text-gray-500 max-w-xs truncate">{g.notes}</div>}
                  </td>
                  <td className="py-2 pr-3 text-xs text-gray-500 whitespace-nowrap">{g.startDate&&g.startDate.slice(0,7)} to {g.endDate ? g.endDate.slice(0,7) : "open"}</td>
                  <td className={"py-2 pr-6 font-medium text-right " + (bn.byId[g.id] != null && bn.byId[g.id] < 0 ? "text-red-600" : "")} title={bn.byId[g.id] == null ? "Inactive grants are not in the forecast, so there is no balance to show." : "Started at " + f$(g.totalAward) + " in " + FC0.slice(0, 7)}>{bn.byId[g.id] == null ? "—" : f$(bn.byId[g.id])}</td>
                  <td className="py-2 pr-3">
                    {(() => {
                      const total = D.inflows
                        .filter((i) => i.grantId === g.id)
                        .reduce((s, i) => s + (+i.amount || 0), 0);
                      const count = D.inflows.filter((i) => i.grantId === g.id).length;
                      return total > 0
                        ? <span className="font-medium text-gray-900">{f$(total)}<span className="text-xs text-gray-500 font-normal ml-1">in {count} installment{count!==1?"s":""}</span></span>
                        : <span className="text-gray-500 text-xs">none planned</span>;
                    })()}
                  </td>
                  <td className="py-2 pr-3 text-sm text-gray-800">{g.idcExempt ? "Exempt" : fp(g.idcRate)}</td>
                  <td className="py-2 whitespace-nowrap text-right">
                    <Btn onClick={() => setForm({...g})} v="ghost" sm>Edit</Btn>
                    <RowMore what={g.code} onDelete={() => deleteGrant(g.id)} items={[
                      { label: expandedGrant===g.id ? "Hide FY" : "FY", onClick: () => setExpandedGrant(expandedGrant===g.id?null:g.id) },
                      { label: actualsGrant===g.id ? "Hide actuals" : "Actuals", onClick: () => setActualsGrant(actualsGrant===g.id?null:g.id) },
                    ]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      {actualsGrant && <ActualsPanel grantId={actualsGrant} data={data} fc={fc||[]} setData={setData} onClose={() => setActualsGrant(null)} />}
      </Card>
      <Card>
        <SH title="Planned inflows & installments" action={<Btn onClick={() => setInfForm({grantId:"",date:"",amount:"",notes:""})}>+ Add inflow</Btn>} />
        {infForm && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-4">
            <div className="font-medium text-green-800 mb-3 text-sm">{infForm.id?"Edit":"New inflow"}</div>
            <div className="grid gap-3 mb-3" style={{ gridTemplateColumns:"repeat(auto-fill,minmax(160px,1fr))" }}>
              <FL label="Grant *"><Sel value={infForm.grantId} onChange={(e) => setInfForm((f) => ({...f,grantId:e.target.value}))}><option value="">Select...</option>{D.grants.map((g) => <option key={g.id} value={g.id}>{g.code}</option>)}</Sel></FL>
              <FL label="Date *"><Inp type="date" value={infForm.date} onChange={(e) => setInfForm((f) => ({...f,date:e.target.value}))} /></FL>
              <FL label="Amount ($) *"><Inp type="number" value={infForm.amount} onChange={(e) => setInfForm((f) => ({...f,amount:e.target.value}))} /></FL>
              <FL label="Notes"><Inp value={infForm.notes||""} onChange={(e) => setInfForm((f) => ({...f,notes:e.target.value}))} /></FL>
            </div>
            <FormError err={err} f={infForm} /><div className="flex gap-2"><Btn onClick={saveInflow}>Save</Btn><Btn onClick={() => setInfForm(null)} v="secondary">Cancel</Btn></div>
          </div>
        )}
        <table className="w-full text-sm tabular-nums">
          <thead><tr className="text-xs text-gray-500 uppercase tracking-wide border-b border-gray-200">{["Grant","Date","Amount","Notes",""].map((h) => <th key={h} className={thc(h)}>{h}</th>)}</tr></thead>
          <tbody>
            {[...D.inflows].sort((a,b) => a.date > b.date ? 1 : -1).map((i) => {
              const g = D.grants.find((g) => g.id === i.grantId);
              return (
                <tr key={i.id} className="border-b border-gray-50">
                  <td className="py-2 pr-3"><Badge c="blue">{g?g.code:"?"}</Badge></td>
                  <td className="py-2 pr-3 text-gray-600">{i.date}</td>
                  <td className="py-2 pr-6 font-medium text-green-700 text-right">{f$(i.amount)}</td>
                  <td className="py-2 pr-3 text-xs text-gray-400">{i.notes}</td>
                  <td className="py-2 whitespace-nowrap">
                    <Btn onClick={() => setInfForm({...i})} v="ghost" sm>Edit</Btn>
                    <RowDelete onDelete={() => deleteInflow(i.id)} what="this inflow" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {D.inflows.length > 0 && (
          <div className="flex justify-between items-center mt-3 pt-3 border-t border-gray-100">
            <span className="text-xs text-gray-500">
              {D.inflows.length} inflow{D.inflows.length!==1?"s":""} across {D.grants.filter(g=>D.inflows.some(i=>i.grantId===g.id)).length} grant{D.grants.filter(g=>D.inflows.some(i=>i.grantId===g.id)).length!==1?"s":""}
            </span>
            <span className="text-sm font-medium text-green-700">
              Total scheduled: {f$(D.inflows.reduce((s,i)=>s+(+i.amount||0),0))}
            </span>
          </div>
        )}
      </Card>


    </div>
  );
}

// ── People ───────────────────────────────────────────────────────────────────
function People({ data, setData }) {
  const D = safe(data);
  const [form, setForm] = useState(null);
  const [err, setErr] = useState(null);
  const [paidId, setPaidId] = useState(null);
  const [q, setQ] = useState("");
  const [openRow, setOpenRow] = useState(null);
  const sort = useSort();
  const paidPerson = paidId ? D.people.find((p) => p.id === paidId) : null;
  // Planned salary for one person on one grant in one month: the forecast's own calculation.
  const plannedFn = (p, grantId, ym) => personGrantMonth(p, grantId, new Date(ym + "-01T00:00:00Z"), D);
  const BP = { name:"",role:"PhD Student",studentStatus:"Domestic",startDate:"",endDate:"",baseMonthly:"",benefits:false,benefitsRate:0.21,allocations:[{grantId:"",fraction:""}],fellowship:"",fellowshipId:"",fellowshipStart:"",notes:"" };

  function savePerson() {
    if (!form.name||!form.startDate||!form.baseMonthly) return setErr({ t: "Name, start date and monthly base are required.", f: form });
    // Validate: check no single month in the forecast exceeds 100% allocation
    // (rows with different date ranges are fine to both be 100%)
    const FC_START_DATE = new Date("2025-04-01T00:00:00Z");
    let overlapError = null;
    for (let mi = 0; mi < 36; mi++) {
      const md = new Date(FC_START_DATE);
      md.setUTCMonth(md.getUTCMonth() + mi);
      const monthTotal = (form.allocations||[]).reduce((s, a) => {
        if (!a.grantId) return s;
        if (a.from && md < new Date(a.from + "T00:00:00Z")) return s;
        if (a.to   && md > new Date(a.to   + "T00:00:00Z")) return s;
        return s + (+a.fraction || 0);
      }, 0);
      if (monthTotal > 1.005) {
        overlapError = md.toLocaleDateString("en-US", { year:"numeric", month:"short" }) + " sums to " + (monthTotal*100).toFixed(0) + "%";
        break;
      }
    }
    if (overlapError) return setErr({ t: "Allocation overlap: " + overlapError + ". It must not exceed 100% in any single month.", f: form });
    if (form.id) {
      setData(function(prev) { var s=safe(prev); s.people=s.people.map(function(p){return p.id===form.id?form:p;}); return s; });
    } else {
      setData(function(prev) { var s=safe(prev); s.people=[...s.people,{...form,id:uid(),active:true}]; return s; });
    }
    setForm(null);
  }
  function deletePerson(id) {
    setData(function(prev) { var s=safe(prev); s.people=s.people.filter(function(p){return p.id!==id;}); return s; });
  }
  function togglePerson(id) {
    setData(function(prev) {
      var s = safe(prev);
      s.people = s.people.map(function(p) { return p.id===id ? {...p, active:!p.active} : p; });
      return s;
    });
  }
  function updAlloc(i, k, v) {
    setForm((f) => {
      const al = [...(f.allocations||[])];
      al[i] = {...al[i], [k]: v};
      return {...f, allocations: al};
    });
  }
  function addAlloc() {
    setForm((f) => ({...f, allocations: [...(f.allocations||[]), {grantId:"",fraction:""}]}));
  }
  function removeAlloc(i) {
    setForm((f) => ({...f, allocations: (f.allocations||[]).filter((_,j) => j!==i)}));
  }
  function updSalaryHistory(i, k, v) {
    setForm((f) => {
      const sh = [...(f.salaryHistory||[])];
      sh[i] = {...sh[i], [k]: v};
      return {...f, salaryHistory: sh};
    });
  }
  function addSalaryHistory() {
    setForm((f) => ({...f, salaryHistory: [...(f.salaryHistory||[]), {base:"", from:"", to:""}]}));
  }
  function removeSalaryHistory(i) {
    setForm((f) => ({...f, salaryHistory: (f.salaryHistory||[]).filter((_,j) => j!==i)}));
  }

  return (
    <div className="space-y-4">
      {paidPerson && <PaidBetween person={paidPerson} data={D} setData={setData} plannedFn={plannedFn} fc0={FC0} onClose={() => setPaidId(null)} />}
      <Card>
        <SH title="Lab personnel & allocations" action={<Btn onClick={() => setForm({...BP})}>+ Add person</Btn>} />
        <Help>Base monthly = current salary or stipend. Annual increase applies from April 2025 forward only — not backdated.</Help>
        {form && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-4">
            <div className="font-medium text-green-800 mb-3 text-sm">{form.id?"Edit person":"New person"}</div>
            <div className="grid gap-3 mb-3" style={{ gridTemplateColumns:"repeat(auto-fill,minmax(185px,1fr))" }}>
              <FL label="Name *"><Inp value={form.name} onChange={(e) => setForm((f) => ({...f,name:e.target.value}))} /></FL>
              <FL label="Role"><Sel value={form.role} onChange={(e) => setForm((f) => ({...f,role:e.target.value}))}>{ROLES.map((r) => <option key={r}>{r}</option>)}</Sel></FL>
              <FL label="Program / hire start *"><Inp type="date" value={form.startDate} onChange={(e) => setForm((f) => ({...f,startDate:e.target.value}))} /></FL>
              <FL label="Expected end / graduation"><Inp type="date" value={form.endDate||""} onChange={(e) => setForm((f) => ({...f,endDate:e.target.value}))} /></FL>
              <FL label="Current base monthly ($) *"><Inp type="number" value={form.baseMonthly} onChange={(e) => setForm((f) => ({...f,baseMonthly:e.target.value}))} /></FL>
              <FL label="Benefits">
                <Sel value={form.benefits?"YES":"NO"} onChange={(e) => setForm((f) => ({...f,benefits:e.target.value==="YES",benefitsRate:e.target.value==="YES"?(f.benefitsRate||0.21):0}))}>
                  <option>YES</option><option>NO</option>
                </Sel>
              </FL>
              {form.benefits && (
                <FL label="Benefits rate">
                  <div className="flex items-center gap-2">
                    <Inp aria-label="Benefits rate" type="number" step="0.01" min="0" max="0.5"
                      value={form.benefitsRate||0.21}
                      onChange={(e) => setForm((f) => ({...f,benefitsRate:+e.target.value}))}
                      className="w-24"
                    />
                    <span className="text-xs text-gray-400">{Math.round((+form.benefitsRate||0.21)*100)}% — M&P: 21%, Tech/RA: 24%</span>
                  </div>
                </FL>
              )}
              {["PhD Student","MSc Student"].includes(form.role) && (
                <FL label="Student status">
                  <Sel value={form.studentStatus||"Domestic"} onChange={(e) => setForm((f) => ({...f,studentStatus:e.target.value}))}>
                    <option>Domestic</option>
                    <option>International</option>
                    <option>N/A</option>
                  </Sel>
                </FL>
              )}
              {["PhD Student","MSc Student"].includes(form.role) && (
                <FL label="Active fellowship (from registry)">
                  <Sel value={form.fellowshipId||""} onChange={(e) => setForm((f) => ({...f,fellowshipId:e.target.value}))}>
                    <option value="">None</option>
                    {(D.fellowships||[]).map((f) => <option key={f.id} value={f.id}>{f.name} (${(+f.stipendMonthly||0).toLocaleString()}/mo{f.coversTuition?" + tuition":""})</option>)}
                  </Sel>
                </FL>
              )}
              {["PhD Student","MSc Student"].includes(form.role) && form.fellowshipId && (
                <FL label="Fellowship start date">
                  <Inp type="date" value={form.fellowshipStart||""} onChange={(e) => setForm((f) => ({...f,fellowshipStart:e.target.value}))} />
                </FL>
              )}
              <FL label="Fellowship notes / status"><Inp value={form.fellowship||""} onChange={(e) => setForm((f) => ({...f,fellowship:e.target.value}))} placeholder="None / Applying CGS-D / Held Vanier" /></FL>
              <FL label="Notes"><Inp value={form.notes||""} onChange={(e) => setForm((f) => ({...f,notes:e.target.value}))} /></FL>
            </div>
            <div className="mb-3">
              <Help>
                Grant allocations — fractions must sum to 1.0 <em>for any given month</em>.
                Use From/To dates to schedule moves between grants. Leave both blank if the allocation applies for the whole forecast.
                Add a new row when moving someone to a different grant.
              </Help>
              {(form.allocations||[]).map((a, i) => (
                <div key={i} className="bg-gray-50 rounded-lg p-3 mb-2 border border-gray-200">
                  <div className="flex gap-2 mb-2 items-end flex-wrap">
                    <div className="flex-[2] min-w-[160px]">
                      <div className="text-xs text-gray-400 mb-1">Grant</div>
                      <Sel aria-label={"Grant, allocation " + (i + 1)} value={a.grantId} onChange={(e) => updAlloc(i, "grantId", e.target.value)}>
                        <option value="">Select grant...</option>
                        {D.grants.map((g) => <option key={g.id} value={g.id}>{g.code} — {g.fullName}</option>)}
                      </Sel>
                    </div>
                    <div className="w-20">
                      <div className="text-xs text-gray-400 mb-1">Fraction</div>
                      <Inp aria-label={"Fraction, allocation " + (i + 1)} type="number" min="0" max="1" step="0.1" placeholder="1.0" value={a.fraction} onChange={(e) => updAlloc(i, "fraction", e.target.value)} />
                    </div>
                    <div className="flex-1 min-w-[130px]">
                      <div className="text-xs text-gray-400 mb-1">From (leave blank = always)</div>
                      <Inp aria-label={"From date, allocation " + (i + 1)} type="date" value={a.from||""} onChange={(e) => updAlloc(i, "from", e.target.value)} />
                    </div>
                    <div className="flex-1 min-w-[130px]">
                      <div className="text-xs text-gray-400 mb-1">To (leave blank = ongoing)</div>
                      <Inp aria-label={"To date, allocation " + (i + 1)} type="date" value={a.to||""} onChange={(e) => updAlloc(i, "to", e.target.value)} />
                    </div>
                    <button onClick={() => removeAlloc(i)} className="text-red-400 hover:text-red-600 px-2 pb-1">x</button>
                  </div>
                  {a.from && a.to && (
                    <div className="text-xs text-blue-600">{a.from} → {a.to}</div>
                  )}
                  {a.from && !a.to && (
                    <div className="text-xs text-green-600">{a.from} → ongoing</div>
                  )}
                  {!a.from && !a.to && (
                    <div className="text-xs text-gray-400">Active for full forecast period</div>
                  )}
                </div>
              ))}
              <Btn onClick={addAlloc} v="secondary" sm>+ Add grant slot</Btn>
            </div>
            <div className="mb-3 mt-2">
              <div className="text-xs text-gray-500 mb-1">Salary / stipend timeline <span className="text-gray-400">(optional — past and future periods)</span></div>
              <Help>Add a row for each period where the salary or benefits rate differs. Leave blank to use the current base monthly and benefits rate for the full forecast. Future dates are treated as upcoming changes.</Help>
              {(form.salaryHistory||[]).map((h, i) => (
                <div key={i} className="bg-gray-50 rounded-lg p-3 mb-2 border border-gray-200 flex gap-2 items-end flex-wrap">
                  <div className="w-28">
                    <div className="text-xs text-gray-400 mb-1">Base ($)</div>
                    <Inp type="number" value={h.base||""} onChange={(e) => updSalaryHistory(i, "base", e.target.value)} placeholder="e.g. 3200"/>
                  </div>
                  <div className="flex-1 min-w-[130px]">
                    <div className="text-xs text-gray-400 mb-1">From</div>
                    <Inp type="date" value={h.from||""} onChange={(e) => updSalaryHistory(i, "from", e.target.value)}/>
                  </div>
                  <div className="flex-1 min-w-[130px]">
                    <div className="text-xs text-gray-400 mb-1">To (blank = ongoing)</div>
                    <Inp type="date" value={h.to||""} onChange={(e) => updSalaryHistory(i, "to", e.target.value)}/>
                  </div>
                  {form.benefits && (
                    <div className="w-28">
                      <div className="text-xs text-gray-400 mb-1">Benefits rate (blank = inherit)</div>
                      <Inp type="number" step="0.01" min="0" max="0.5"
                        value={h.benefitsRate||""}
                        onChange={(e) => updSalaryHistory(i, "benefitsRate", e.target.value)}
                        placeholder={String(Math.round((+form.benefitsRate||0.21)*100)) + "%"}
                      />
                    </div>
                  )}
                  <button onClick={() => removeSalaryHistory(i)} className="text-red-400 hover:text-red-600 px-2 pb-1">x</button>
                </div>
              ))}
              <Btn onClick={addSalaryHistory} v="secondary" sm>+ Add salary period</Btn>
              <span className="text-xs text-gray-400 ml-2">Leave benefits rate blank to inherit from the person's current rate</span>
            </div>
            <FormError err={err} f={form} /><div className="flex gap-2"><Btn onClick={savePerson}>Save</Btn><Btn onClick={() => setForm(null)} v="secondary">Cancel</Btn></div>
          </div>
        )}
        <SearchBox value={q} onChange={setQ} placeholder="Search people, roles or grants" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead><tr className="text-xs text-gray-500 border-b border-gray-200">
              <PlainTh label="ACTIVE" title="Whether this person shows on the Lab Members tab. The end date, not this switch, is what stops the forecast." />
              <SortTh label="Name" k="name" sort={sort} />
              <SortTh label="Monthly base" k="base" sort={sort} right />
              <PlainTh label="COST TO GRANTS / MONTH" title="What the grants pay each month: base plus benefits, or stipend plus tuition less any fellowship." />
              <PlainTh label="PAID FROM" />
              <th></th>
            </tr></thead>
            <tbody>
              {sort.apply(D.people.filter((p) => {
                const t = q.trim().toLowerCase();
                if (!t) return true;
                const codes = (p.allocations || []).map((a) => { const g = D.grants.find((x) => x.id === a.grantId); return g ? g.code : ""; }).join(" ");
                return (p.name + " " + p.role + " " + codes + " " + (p.fellowship || "")).toLowerCase().includes(t);
              }), { name: (p) => lastNameKey(p.name), base: (p) => +p.baseMonthly || 0 }, byLastName).map((p) => {
                const y = yrs(p.startDate, new Date());
                const isS = ["PhD Student","MSc Student"].includes(p.role);
                const yrStr = isS ? "Yr "+(Math.floor(y)+1) : p.role==="Postdoc" ? "PD"+(Math.floor(y)+1) : "—";
                const late = (p.role==="PhD Student"&&y>=4)||(p.role==="MSc Student"&&y>=2);
                const isOpen = openRow === p.id;
                return (
                  <React.Fragment key={p.id}>
                  <tr className={"border-b border-gray-50 " + (!p.active ? "opacity-40" : "")}>
                    <td className="py-2 pr-3">
                      <button onClick={() => togglePerson(p.id)}
                        className={"px-2 py-0.5 rounded text-xs font-medium " + (p.active ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-500")}>
                        {p.active ? "YES" : "NO"}
                      </button>
                    </td>
                    <td className="py-2 pr-3">
                      <button onClick={() => setOpenRow(isOpen ? null : p.id)} aria-expanded={isOpen} title="Show or hide this person's details" className="font-medium text-left hover:underline">{isOpen ? "▾ " : "▸ "}{p.name}</button>
                      <div className="text-xs text-gray-500 ml-4">{p.role}{yrStr !== "—" ? " · " : ""}{yrStr !== "—" && <span className={late ? "text-red-600 font-medium" : ""}>{isS ? "year " + (Math.floor(y)+1) : "postdoc year " + (Math.floor(y)+1)}{late ? " (past the usual length)" : ""}</span>}</div>
                      {(() => {
                        const gap = firstUnallocatedDate(p);
                        if (!gap) return null;
                        return <div className="text-xs text-amber-700 font-medium mt-0.5 ml-4">No grant assigned from {gap}</div>;
                      })()}
                    </td>
                    <td className="py-2 pr-6 font-medium text-right">{f$(p.baseMonthly)}</td>
                    <td className="py-2 pr-3 font-medium text-xs">
                      {["PhD Student","MSc Student"].includes(p.role) ? (() => {
                        const now = new Date();
                        const tui = getTuitionMonthly(p, now, D.settings);
                        const felOff = getFellowshipOffset(p, now, D.fellowships||[]);
                        const grantPays = Math.max(0, +p.baseMonthly - felOff.stipend) + (felOff.coversTuition ? Math.max(0, tui - felOff.tuitionAmount) : tui);
                        return (
                          <div>
                            <div className="text-gray-800">{f$(Math.round(grantPays))}/mo</div>
                            {tui > 0 && <div className="text-gray-400">incl. {f$(Math.round(tui))} tuition</div>}
                            {felOff.stipend > 0 && <div className="text-green-600">–{f$(felOff.stipend)} fellowship</div>}
                          </div>
                        );
                      })() : p.benefits ? (
                        <div>
                          <div className="text-gray-800">{f$(Math.round(+p.baseMonthly * (1 + (+p.benefitsRate||0.21))))}/mo</div>
                          <div className="text-gray-400">incl. {Math.round((+p.benefitsRate||0.21)*100)}% benefits</div>
                        </div>
                      ) : (
                        <div>
                          <div className="text-gray-800">{f$(+p.baseMonthly||0)}/mo</div>
                          <div className="text-gray-400">no benefits</div>
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-xs">
                      {(p.allocations||[]).filter((a) => a.grantId).map((a, i) => {
                        const g = D.grants.find((g) => g.id === a.grantId);
                        const dated = a.from || a.to;
                        return (
                          <span key={i} className="mr-1 inline-block mb-0.5">
                            <Badge c="blue">{g?g.code:"?"}</Badge>
                            <span className="text-xs text-gray-600 ml-0.5">{(+a.fraction*100).toFixed(0)}%</span>
                            {dated && <span className="text-xs text-gray-400 ml-0.5">({a.from?a.from.slice(0,7):"start"}→{a.to?a.to.slice(0,7):"open"})</span>}
                          </span>
                        );
                      })}
                    </td>
                    <td className="py-2 whitespace-nowrap text-right">
                      <Btn onClick={() => setForm({...p})} v="ghost" sm>Edit</Btn>
                      <RowMore what={p.name} items={[{ label: "Paid between", onClick: () => { setPaidId(p.id); window.scrollTo({ top: 0, behavior: "smooth" }); } }]} onDelete={() => deletePerson(p.id)} />
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-gray-100 bg-gray-50">
                      <td></td>
                      <td colSpan={5} className="py-3 pr-3">
                        <div className="grid gap-x-6 gap-y-2" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" }}>
                          <Fact label="Start">{p.startDate}</Fact>
                          <Fact label="Expected end">{p.endDate}</Fact>
                          {isS && <Fact label="Tuition status">{p.studentStatus || "Domestic"}</Fact>}
                          <Fact label="Benefits">{isS ? "None (student)" : p.benefits ? Math.round((+p.benefitsRate || 0.21) * 100) + "%" : "None"}</Fact>
                          <Fact label="Fellowship">{p.fellowship}</Fact>
                          <Fact label="Notes">{p.notes}</Fact>
                        </div>
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ── Research ─────────────────────────────────────────────────────────────────
function Research({ data, setData }) {
  const D = safe(data);
  const [form, setForm] = useState(null);
  const [err, setErr] = useState(null);
  const [filter, setFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [grantFilter, setGrantFilter] = useState("");
  const sort = useSort();
  const BR = { grantId:"",category:"",monthlyBase:"",escalation:0,from:"",to:"",notes:"" };
  // When adding new item, pre-select the currently filtered grant
  function openNewForm() { setForm({...BR, grantId: grantFilter || ""}); }

  function saveResearch() {
    if (!form.grantId||!form.category||!form.monthlyBase) return setErr({ t: "Grant, category and monthly base are required.", f: form });
    if (form.id) {
      setData(function(prev) { var s=safe(prev); s.research=s.research.map(function(r){return r.id===form.id?form:r;}); return s; });
    } else {
      setData(function(prev) { var s=safe(prev); s.research=[...s.research,{...form,id:uid()}]; return s; });
    }
    setForm(null);
  }
  function deleteResearch(id) {
    setData(function(prev) { var s=safe(prev); s.research=s.research.filter(function(r){return r.id!==id;}); return s; });
  }

  const sums = D.grants.filter((g) => g.active).map((g) => {
    const items = D.research.filter((r) => r.grantId===g.id);
    const monthlyTotal = items.reduce((s,r) => s+(+r.monthlyBase||0), 0);
    const periodTotal = items.reduce((s,r) => {
      const mo = countMonths(r.from, r.to);
      return s + (mo !== null ? (+r.monthlyBase||0) * mo : 0);
    }, 0);
    const hasPeriods = items.some((r) => r.from && r.to);
    return { ...g, total: monthlyTotal, count: items.length, periodTotal, hasPeriods };
  });
  const filtered = D.research.filter((r) => {
    if (grantFilter && r.grantId !== grantFilter) return false;
    if (filter && !r.category.toLowerCase().includes(filter.toLowerCase())) return false;
    if (monthFilter) {
      const md = new Date(monthFilter + "-01T00:00:00Z");
      if (r.from && md < new Date(r.from + "-01T00:00:00Z")) return false;
      if (r.to   && md > new Date(r.to   + "-01T00:00:00Z")) return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex gap-3 flex-wrap">
        {sums.map((g) => (
          <div key={g.id} className="bg-white border border-gray-200 rounded-lg p-3 flex-1 min-w-[140px]">
            <div className="text-xs text-gray-400 font-medium">{g.code}</div>
            <div className="text-lg font-medium text-gray-800 mt-1">{f$(g.total)}<span className="text-xs text-gray-400 font-normal">/mo</span></div>
            {g.hasPeriods && <div className="text-xs text-blue-700 font-medium mt-0.5">{f$(g.periodTotal)} total committed</div>}
            <div className="text-xs text-gray-400 mt-0.5">{g.count} items · IDC {g.idcExempt?"exempt":fp(g.idcRate)}</div>
          </div>
        ))}
      </div>
      <Card>
        <SH title="Research cost items" action={<Btn onClick={openNewForm}>+ Add cost item</Btn>} />
        <p className="text-xs text-gray-400 mb-3">Suggested: {CATS.slice(0,6).join(" · ")} ...</p>
        {form && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-4">
            <div className="font-medium text-green-800 mb-3 text-sm">{form.id?"Edit item":"New cost item"}</div>
            <div className="grid gap-3 mb-3" style={{ gridTemplateColumns:"repeat(auto-fill,minmax(180px,1fr))" }}>
              <FL label="Grant *"><Sel value={form.grantId} onChange={(e) => setForm((f) => ({...f,grantId:e.target.value}))}><option value="">Select...</option>{D.grants.map((g) => <option key={g.id} value={g.id}>{g.code}</option>)}</Sel></FL>
              <FL label="Category *">
                <input list="cats" className="w-full border border-gray-300 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:border-blue-400" value={form.category} onChange={(e) => setForm((f) => ({...f,category:e.target.value}))} placeholder="e.g. Sequencing-NGS" />
                <datalist id="cats">{CATS.map((c) => <option key={c} value={c} />)}</datalist>
              </FL>
              <FL label="Monthly base ($) *"><Inp type="number" value={form.monthlyBase} onChange={(e) => setForm((f) => ({...f,monthlyBase:e.target.value}))} /></FL>
              <FL label="Escalation (%/yr)"><Inp type="number" step="0.01" min="0" max="1" value={form.escalation} onChange={(e) => setForm((f) => ({...f,escalation:e.target.value}))} placeholder="0.03 = 3%/yr" /></FL>
              <FL label="From month (YYYY-MM, blank = always)"><Inp type="month" value={form.from||""} onChange={(e) => setForm((f) => ({...f,from:e.target.value}))} /></FL>
              <FL label="To month (YYYY-MM, blank = ongoing)"><Inp type="month" value={form.to||""} onChange={(e) => setForm((f) => ({...f,to:e.target.value}))} /></FL>
              <FL label="Notes"><Inp value={form.notes||""} onChange={(e) => setForm((f) => ({...f,notes:e.target.value}))} /></FL>
            </div>
            <FormError err={err} f={form} /><div className="flex gap-2"><Btn onClick={saveResearch}>Save</Btn><Btn onClick={() => setForm(null)} v="secondary">Cancel</Btn></div>
          </div>
        )}
        {/* Grant filter buttons */}
        <div className="flex gap-2 flex-wrap items-center mb-3">
          <span className="text-xs text-gray-400">Grant:</span>
          <button onClick={() => setGrantFilter("")}
            className={"px-3 py-1 rounded text-xs font-medium border " + (!grantFilter ? "bg-blue-700 text-white border-blue-700" : "bg-white text-gray-500 border-gray-300 hover:bg-gray-50")}>
            All
          </button>
          {D.grants.filter((g) => g.active).map((g) => {
            const count = D.research.filter((r) => r.grantId === g.id).length;
            if (count === 0) return null;
            const active = grantFilter === g.id;
            return (
              <button key={g.id} onClick={() => setGrantFilter(active ? "" : g.id)}
                className={"px-3 py-1 rounded text-xs font-medium border " + (active ? "bg-blue-700 text-white border-blue-700" : "bg-white text-gray-500 border-gray-300 hover:bg-gray-50")}>
                {g.code} <span className={active ? "text-blue-200" : "text-gray-400"}>{count}</span>
              </button>
            );
          })}
        </div>
        <div className="flex gap-3 mb-3 flex-wrap items-end">
          <div>
            <div className="text-xs text-gray-400 mb-1">Filter by category</div>
            <Inp aria-label="Filter by category" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="e.g. Sequencing" className="max-w-xs" />
          </div>
          <div>
            <div className="text-xs text-gray-400 mb-1">Filter by month (reconcile)</div>
            <Inp aria-label="Filter by month" type="month" value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="w-40" />
          </div>
          {monthFilter && (
            <div>
              <div className="text-xs text-gray-400 mb-1">Total active this month</div>
              <div className="text-sm font-medium text-blue-700 border border-gray-200 rounded-md px-3 py-1.5 bg-white">
                {f$(filtered.reduce((s, r) => {
                  const md = new Date(monthFilter + "-01T00:00:00Z");
                  if (r.from && md < new Date(r.from + "-01T00:00:00Z")) return s;
                  if (r.to   && md > new Date(r.to   + "-01T00:00:00Z")) return s;
                  return s + (+r.monthlyBase || 0);
                }, 0))}/mo
              </div>
            </div>
          )}
          {monthFilter && <Btn onClick={() => setMonthFilter("")} v="secondary" sm>Clear month</Btn>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead><tr className="text-xs text-gray-500 border-b border-gray-200">
              <SortTh label="Category" k="category" sort={sort} />
              <SortTh label="Grant" k="grant" sort={sort} />
              <SortTh label="Per month" k="monthly" sort={sort} right />
              <SortTh label="Active period" k="from" sort={sort} />
              <PlainTh label="PERIOD TOTAL" />
              <th></th>
            </tr></thead>
            <tbody>
              {sort.apply(filtered, {
                category: (r) => String(r.category || "").toLowerCase(),
                grant: (r) => { const g = D.grants.find((x) => x.id === r.grantId); return g ? String(g.code).toLowerCase() : ""; },
                monthly: (r) => +r.monthlyBase || 0,
                from: (r) => r.from || "",
              }).map((r) => {
                const g = D.grants.find((g) => g.id===r.grantId);
                return (
                  <tr key={r.id} className="border-b border-gray-50">
                    <td className="py-2 pr-3">
                      <div className="font-medium text-gray-900 whitespace-nowrap">{r.category}{r.source === "workday" && <span className="ml-2 px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 text-xs font-normal" title="Imported from a Workday ledger">Workday</span>}</div>
                      {r.notes && <div className="text-xs text-gray-500 max-w-md truncate" title={r.notes}>{r.notes}</div>}
                    </td>
                    <td className="py-2 pr-3"><Badge c="blue">{g?g.code:"—"}</Badge></td>
                    <td className="py-2 pr-6 font-medium text-right">{f$(r.monthlyBase)}{+r.escalation > 0 && <div className="text-xs text-gray-500 font-normal" title="Annual escalation applied in the forecast">Esc. {fp(r.escalation)}</div>}</td>
                    <td className="py-2 pr-3 text-xs text-gray-500">
                      {r.from || r.to
                        ? <span>{r.from||"start"} to {r.to||"ongoing"}</span>
                        : <span>whole forecast</span>}
                    </td>
                    <td className="py-2 pr-3 text-sm">
                      {r.from && r.to
                        ? <span className="font-medium text-gray-800">{f$(+r.monthlyBase * countMonths(r.from, r.to))}<span className="text-xs text-gray-400 font-normal ml-1">({countMonths(r.from, r.to)}mo)</span></span>
                        : <span className="text-gray-400 text-xs">ongoing</span>}
                    </td>
                    <td className="py-2 whitespace-nowrap text-right">
                      <Btn onClick={() => setForm({...r})} v="ghost" sm>Edit</Btn>
                      <RowMore what="this research line" onDelete={() => deleteResearch(r.id)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ── Students ─────────────────────────────────────────────────────────────────
function Students({ data }) {
  const D = safe(data);

  // All role groups
  const GROUPS = [
    { key: "students",    label: "Students",           roles: ["PhD Student","MSc Student"] },
    { key: "postdocs",    label: "Postdocs",            roles: ["Postdoc"] },
    { key: "associates",  label: "Research Associates", roles: ["Research Associate"] },
    { key: "staff",       label: "Staff",               roles: ["Research Staff"] },
    { key: "other",       label: "Other",               roles: ["Undergraduate","Prospective Student"] },
  ];

  const [activeGroups, setActiveGroups] = useState(["students","postdocs","associates","staff","other"]);

  function toggleGroup(key) {
    setActiveGroups((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  const activeRoles = GROUPS.filter((g) => activeGroups.includes(g.key)).flatMap((g) => g.roles);
  const people = D.people.filter((p) => p.active !== false && activeRoles.includes(p.role));
  const [mq, setMq] = useState("");
  const mqHit = function (p) { const t = mq.trim().toLowerCase(); return !t || [p.name, p.role, p.fellowship, p.notes].some(function (v) { return String(v || "").toLowerCase().indexOf(t) >= 0; }); };

  function PersonCard({ p }) {
    const y = yrs(p.startDate, new Date());
    const rec = recForStudent(p);
    const rs = rec ? RS[rec.level] : null;
    const mo = p.endDate ? moLeft(p.endDate) : null;
    const gap = firstUnallocatedDate(p);
    const grants = (p.allocations||[]).filter((a) => a.grantId).map((a) => {
      const g = D.grants.find((g) => g.id===a.grantId);
      return g ? g.code+" ("+(+a.fraction*100).toFixed(0)+"%)" : null;
    }).filter(Boolean);

    const isStudent = ["PhD Student","MSc Student"].includes(p.role);
    const yearLabel = isStudent
      ? "Year " + (Math.floor(y)+1)
      : p.role === "Postdoc" || p.role === "Research Associate"
        ? "PD/RA year " + (Math.floor(y)+1)
        : "—";

    // ── Annual salary calculation ─────────────────────────────────────────────
    const history = Array.isArray(p.salaryHistory) ? p.salaryHistory : [];
    const todayStr = new Date().toISOString().slice(0,10);

    // Current salary = baseMonthly (what they're being paid right now)
    const base = +p.baseMonthly || 0;
    const annualSalary = base * 12;
    const benRate = +p.benefitsRate || 0.21;
    const annualCost = isStudent ? annualSalary : Math.round(annualSalary * (p.benefits ? 1 + benRate : 1));

    // Future raise: earliest history row with a from date in the future
    const futureRaise = history
      .filter((h) => h.base && h.from && h.from > todayStr)
      .sort((a, b) => a.from < b.from ? -1 : 1)[0];

    // Past change: most recent history row already in effect
    const pastChange = history
      .filter((h) => h.base && h.from && h.from <= todayStr)
      .sort((a, b) => a.from > b.from ? -1 : 1)[0];

    const isSeptChange = pastChange && pastChange.from && pastChange.from.includes("-09-");
    const salaryLabel = isStudent
      ? (pastChange ? (isSeptChange ? "Updated stipend as of Sep " + pastChange.from.slice(0,4) : "Updated stipend as of " + pastChange.from.slice(0,7)) : null)
      : (pastChange ? "Salary updated " + pastChange.from.slice(0,7) : null);

    const futureBase = futureRaise ? (+futureRaise.base || 0) : 0;
    const futureAnnual = futureBase * 12;
    // Use the period-specific benefits rate if set, otherwise inherit current
    const futureBenRate = (futureRaise && futureRaise.benefitsRate) ? +futureRaise.benefitsRate : benRate;
    const futureCost = Math.round(futureAnnual * (p.benefits ? 1 + futureBenRate : 1));
    const futureLabel = futureRaise
      ? (isStudent
          ? "Stipend changing to " + f$(futureBase) + "/mo from " + futureRaise.from.slice(0,7)
          : "New salary from " + futureRaise.from.slice(0,7) + ": " + f$(futureBase) + "/mo → " + f$(futureAnnual) + "/yr · " + f$(futureCost) + "/yr to lab (incl. " + Math.round(futureBenRate*100) + "% benefits)")
      : null;

    // Card border: unallocated overrides everything
    const cardStyle = gap
      ? "bg-yellow-50 border-yellow-300 border-l-yellow-400"
      : rs ? rs.bg + " " + rs.border
      : "bg-white border-gray-200 border-l-gray-300";

    return (
      <div className={"rounded-lg p-4 border-l-4 border " + cardStyle}>
        <div className="flex justify-between items-start gap-3 flex-wrap">
          <div className="flex-1">
            <div className="font-medium text-gray-800">{p.name}</div>
            <div className="text-xs text-gray-500 mt-1">
              {p.role} · {yearLabel} · Started {p.startDate}
              {mo !== null && <span className={"ml-2 " + (mo<12 ? "text-red-600 font-medium" : "")}> · {mo}mo funding left</span>}
            </div>
            <div className="text-xs text-gray-400 mt-1">
              Grants: {grants.join(", ")||"none"}
              {isStudent && p.fellowship && <span> · Fellowship: {p.fellowship}</span>}
            </div>
            {gap && (
              <div className="text-xs text-yellow-700 font-medium mt-1">
                ⚠ No allocation from {gap} — add a grant slot in People tab
              </div>
            )}
            {/* Annual salary line */}
            <div className="mt-2 pt-2 border-t border-gray-100">
              {salaryLabel && (
                <div className="text-xs text-blue-600 font-medium mb-0.5">{salaryLabel}</div>
              )}
              <div className="flex gap-4 flex-wrap">
                <div className="text-xs text-gray-500">
                  <span className="text-gray-400">Current: </span>
                  {f$(base)}/mo
                  <span className="text-gray-400 ml-1">→</span>
                  <span className="font-medium text-gray-700 ml-1">{f$(annualSalary)}/yr</span>
                </div>
                {!isStudent && (
                  <div className="text-xs text-gray-400">
                    Total to lab: <span className="font-medium text-gray-600">{f$(annualCost)}/yr</span>
                    {p.benefits && <span className="ml-1">(incl. {Math.round(benRate*100)}% benefits)</span>}
                  </div>
                )}
              </div>
              {futureLabel && (
                <div className="text-xs text-green-600 font-medium mt-1">↑ {futureLabel}</div>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-1 items-end">
            {gap && <span className="px-2 py-1 rounded text-xs font-medium bg-yellow-100 text-yellow-800">Unallocated</span>}
            {rs && !gap && <span className={"px-2 py-1 rounded text-xs font-medium " + rs.badge}>{rs.lbl}</span>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <SearchBox value={mq} onChange={setMq} placeholder="Search lab members" />
      {/* Group toggles */}
      <div className="flex gap-2 flex-wrap items-center">
        <span className="text-xs text-gray-400">Show:</span>
        {GROUPS.map((g) => {
          const count = D.people.filter((p) => p.active !== false && g.roles.includes(p.role)).length;
          if (count === 0) return null;
          const on = activeGroups.includes(g.key);
          return (
            <button key={g.key} onClick={() => toggleGroup(g.key)}
              className={"px-3 py-1 rounded text-xs font-medium border transition-colors " +
                (on ? "bg-blue-700 text-white border-blue-700" : "bg-white text-gray-500 border-gray-300 hover:bg-gray-50")}>
              {g.label} <span className={"ml-1 " + (on ? "text-blue-200" : "text-gray-400")}>{count}</span>
            </button>
          );
        })}
        <button onClick={() => setActiveGroups(GROUPS.map((g) => g.key))}
          className="text-xs text-blue-500 hover:text-blue-700 ml-1">Show all</button>
      </div>

      {/* Cards per group */}
      {GROUPS.filter((g) => activeGroups.includes(g.key)).map((g) => {
        const groupPeople = D.people.filter((p) => p.active !== false && g.roles.includes(p.role) && mqHit(p)).sort(byLastName);
        if (groupPeople.length === 0) return null;
        return (
          <div key={g.key}>
            <div className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">{g.label}</div>
            <div className="space-y-2">
              {groupPeople.map((p) => <PersonCard key={p.id} p={p} />)}
            </div>
          </div>
        );
      })}

      {people.length === 0 && (
        <div className="text-center py-12 text-gray-400">No people in the selected groups.</div>
      )}
    </div>
  );
}

// ── Settings ─────────────────────────────────────────────────────────────────
// ── Fellowship Registry ───────────────────────────────────────────────────────
function FellowshipRegistry({ data, setData }) {
  const D = safe(data);
  const [form, setForm] = useState(null);
  const [err, setErr] = useState(null);
  const BF = { name:"", stipendMonthly:"", coversTuition:false, tuitionAmount:"", maxMonths:"24", notes:"" };

  function saveFellowship() {
    if (!form.name || !form.stipendMonthly) return setErr({ t: "Name and monthly stipend are required.", f: form });
    if (form.id) {
      setData(function(prev) { var s=safe(prev); s.fellowships=s.fellowships.map(function(f){return f.id===form.id?form:f;}); return s; });
    } else {
      setData(function(prev) { var s=safe(prev); s.fellowships=[...s.fellowships,{...form,id:uid()}]; return s; });
    }
    setForm(null);
  }
  function deleteFellowship(id) {
    setData(function(prev) { var s=safe(prev); s.fellowships=s.fellowships.filter(function(f){return f.id!==id;}); return s; });
  }

  return (
    <Card>
      <SH title="Fellowship registry"
        action={<Btn onClick={() => setForm({...BF})} sm>+ Add fellowship</Btn>} />
      <Help>
        Define each fellowship type once here. Then assign fellowships to students in the People tab.
        The forecast deducts the fellowship stipend from what the grant pays, and optionally removes tuition charges too.
      </Help>
      {form && (
        <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 mb-4">
          <div className="font-medium text-purple-800 mb-3 text-sm">{form.id?"Edit fellowship":"New fellowship type"}</div>
          <div className="grid gap-3 mb-3" style={{gridTemplateColumns:"repeat(auto-fill,minmax(185px,1fr))"}}>
            <FL label="Fellowship name *">
              <Inp value={form.name} onChange={(e) => setForm((f) => ({...f,name:e.target.value}))} placeholder="e.g. NSERC CGS-D" />
            </FL>
            <FL label="Monthly stipend ($) *">
              <Inp type="number" value={form.stipendMonthly} onChange={(e) => setForm((f) => ({...f,stipendMonthly:e.target.value}))} placeholder="e.g. 2083" />
            </FL>
            <FL label="Duration (months)">
              <Inp type="number" value={form.maxMonths} onChange={(e) => setForm((f) => ({...f,maxMonths:e.target.value}))} placeholder="e.g. 24" />
            </FL>
            <FL label="Covers tuition?">
              <Sel value={form.coversTuition?"YES":"NO"} onChange={(e) => setForm((f) => ({...f,coversTuition:e.target.value==="YES"}))}>
                <option>NO</option>
                <option>YES</option>
              </Sel>
            </FL>
            {form.coversTuition && (
              <FL label="Tuition coverage ($/mo, 0 = full)">
                <Inp type="number" value={form.tuitionAmount} onChange={(e) => setForm((f) => ({...f,tuitionAmount:e.target.value}))} placeholder="0 = covers all" />
              </FL>
            )}
            <FL label="Notes">
              <Inp value={form.notes||""} onChange={(e) => setForm((f) => ({...f,notes:e.target.value}))} placeholder="e.g. CIHR doctoral, 2 years" />
            </FL>
          </div>
          <div className="flex gap-2">
            <FormError err={err} f={form} /><Btn onClick={saveFellowship}>Save</Btn>
            <Btn onClick={() => setForm(null)} v="secondary">Cancel</Btn>
          </div>
        </div>
      )}
      {D.fellowships.length === 0 && !form && (
        <div className="text-center py-6 text-gray-400 text-sm">No fellowships defined yet. Add common ones like NSERC CGS-D, Vanier, CIHR, Banting.</div>
      )}
      {D.fellowships.length > 0 && (
        <table className="w-full text-sm tabular-nums">
          <thead><tr className="text-xs text-gray-500 uppercase tracking-wide border-b border-gray-200">
            {["Name","Stipend/mo","Duration","Tuition coverage","Notes",""].map((h) => <th key={h} className={thc(h)}>{h}</th>)}
          </tr></thead>
          <tbody>
            {D.fellowships.map((f) => (
              <tr key={f.id} className="border-b border-gray-50">
                <td className="py-2 pr-3 font-medium text-purple-700">{f.name}</td>
                <td className="py-2 pr-3 font-medium text-green-700">{f$(+f.stipendMonthly||0)}</td>
                <td className="py-2 pr-3 text-gray-600">{f.maxMonths||"—"} mo</td>
                <td className="py-2 pr-3">
                  {f.coversTuition
                    ? <Badge c="green">{+f.tuitionAmount > 0 ? f$(+f.tuitionAmount)+"/mo" : "Full coverage"}</Badge>
                    : <Badge c="gray">Not covered</Badge>}
                </td>
                <td className="py-2 pr-3 text-xs text-gray-400">{f.notes}</td>
                <td className="py-2 whitespace-nowrap">
                  <Btn onClick={() => setForm({...f})} v="ghost" sm>Edit</Btn>
                  <RowDelete onDelete={() => deleteFellowship(f.id)} what="this fellowship" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function FormError({ err, f }) {
  // Shown beside Save. It goes away as soon as the form is edited, because the form object changes.
  if (!err || err.f !== f) return null;
  return <div role="alert" className="w-full text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-1.5 mb-2">{err.t}</div>;
}

function Settings({ data, setData, userName, setUserName, rpif }) {
  const [sec, setSec] = useState("account");
  const [ioMsg, setIoMsg] = useState(null);
  const [askClear, setAskClear] = useState(false);
  const D = safe(data);
  const s = D.settings;
  const fileRef = useRef();

  function updSetting(k, v) {
    setData(function(prev) {
      var sd = safe(prev);
      sd.settings = {...sd.settings, [k]: v};
      return sd;
    });
  }
  function exportData() {
    const blob = new Blob([JSON.stringify(safe(data), null, 2)], { type:"application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "yachie-lab-gms-" + new Date().toISOString().slice(0,10) + ".json";
    a.click();
    URL.revokeObjectURL(url);
  }
  function importData(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(ev) {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (!parsed.grants || !parsed.people) throw new Error("Invalid");
        setData(safe(parsed));
        setIoMsg({ ok: true, t: "Data imported from " + file.name + ". Use Undo in the header to go back." });
      } catch(err) {
        setIoMsg({ ok: false, t: "Could not read " + file.name + ". Make sure it is a GMS export JSON." });
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function Row({ label, desc, k, step, min, max, fmt }) {
    return (
      <div className="flex items-center justify-between py-3 border-b border-gray-100 gap-4">
        <div className="flex-1">
          <div className="text-sm font-medium text-gray-700">{label}</div>
          <div className="text-xs text-gray-400 mt-0.5">{desc} · Now: <strong className="text-blue-700">{fmt(s[k])}</strong></div>
        </div>
        <input aria-label={label} type="number" step={step} min={min} max={max} value={s[k]||0} onChange={(e) => updSetting(k, +e.target.value)}
          className="w-28 border border-yellow-300 bg-yellow-50 rounded-md px-3 py-1.5 text-sm text-center font-medium text-blue-800 focus:outline-none" />
      </div>
    );
  }

  const SECS = [["account", "Account and data"], ["forecast", "Forecast and tuition"], ["fellowships", "Fellowships"], ["rpif", "RPIF details"]];
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap" role="tablist" aria-label="Settings sections">
        {SECS.map(function (x) { return <button key={x[0]} role="tab" aria-selected={sec === x[0]} onClick={() => setSec(x[0])} className={"px-3 py-1.5 text-sm rounded-md " + (sec === x[0] ? "bg-blue-700 text-white" : "bg-white border border-gray-300 text-gray-700 hover:bg-gray-50")}>{x[1]}</button>; })}
      </div>
      {sec === "account" && <Card>
        <SH title="Your account" />
        <div className="flex gap-3 items-center flex-wrap text-sm text-gray-700">
          <span>Signed in as <b>{userName || "..."}</b>. This name is shown on saves.</span>
          <a href="/account" className="text-blue-700 underline">Change password or manage accounts</a>
        </div>
      </Card>}
      {sec === "forecast" && <Card>
        <SH title="Forecast assumptions" />
        <Help>Changes here update all forecasts instantly. Base monthly = stipend only (no tuition). Tuition is calculated separately below based on student status and year. PhD & MSc students have flat stipends. Staff and postdocs escalate annually.</Help>


      </Card>}
      {sec === "account" && <Card>
        <SH title="Export and import data" />
        <Help>Export to back up your data or share with your manager. Import to load a previously exported file.</Help>
        <div className="flex gap-3 flex-wrap">
          <Btn onClick={exportData}>Export as JSON</Btn>
          <div>
            <input ref={fileRef} type="file" accept=".json" onChange={importData} style={{ display:"none" }} />
            <Btn onClick={() => fileRef.current && fileRef.current.click()} v="secondary">Import JSON</Btn>
          </div>
        </div>
        {ioMsg && <div role={ioMsg.ok ? "status" : "alert"} className={"mt-3 text-sm border rounded-md px-3 py-1.5 " + (ioMsg.ok ? "text-green-800 bg-green-50 border-green-200" : "text-red-700 bg-red-50 border-red-200")}>{ioMsg.t}</div>}
      </Card>}
      {sec === "forecast" && <Card>
        <SH title="Tuition rates (monthly: annual divided by 12)"
          action={<span className="text-xs text-gray-400">Applied to PhD & MSc students based on status and year</span>} />
        <Help>
          Set the monthly tuition amount for each category. International rates are typically 2-3x domestic. Year 3+ rates for PhD are often lower at some universities (e.g. tuition waiver programs). Annual escalation applies to all rates.
        </Help>
        <div className="grid gap-0 mb-2">
          <Row label="PhD, Domestic, Year 1-2" desc="Monthly tuition charged to grant" k="domPhDYr12" step="10" min="0" max="5000" fmt={f$} />
          <Row label="PhD, Domestic, Year 3+" desc="Monthly tuition charged to grant" k="domPhDYr3plus" step="10" min="0" max="5000" fmt={f$} />
          <Row label="PhD, International, Year 1-2" desc="Monthly tuition charged to grant" k="intlPhDYr12" step="10" min="0" max="8000" fmt={f$} />
          <Row label="PhD, International, Year 3+" desc="Monthly tuition charged to grant" k="intlPhDYr3plus" step="10" min="0" max="8000" fmt={f$} />
          <Row label="MSc, Domestic, Year 1" desc="Monthly tuition charged to grant" k="domMScYr12" step="10" min="0" max="5000" fmt={f$} />
          <Row label="MSc, Domestic, Year 2+" desc="Monthly tuition charged to grant" k="domMScYr2plus" step="10" min="0" max="5000" fmt={f$} />
          <Row label="MSc, International, Year 1" desc="Monthly tuition charged to grant" k="intlMScYr12" step="10" min="0" max="8000" fmt={f$} />
          <Row label="MSc, International, Year 2+" desc="Monthly tuition charged to grant" k="intlMScYr2plus" step="10" min="0" max="8000" fmt={f$} />
          <Row label="Annual tuition escalation" desc="Applied to all tuition rates year over year" k="tuitionEscalation" step="0.005" min="0" max="0.15" fmt={fp} />
        </div>
      </Card>}
      {sec === "fellowships" && <FellowshipRegistry data={data} setData={setData} />}
      {sec === "rpif" && rpif}
      {sec === "account" && <Card className="border-red-200">
        <SH title="Reset" />
        {!askClear ? <Btn onClick={() => setAskClear(true)} v="danger">Clear everything</Btn> : (
          <div role="alert" className="flex items-center gap-3 flex-wrap text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            <span>Clear all grants, people, research lines and settings? Undo in the header brings them back until you refresh or sign out.</span>
            <Btn onClick={() => { setAskClear(false); setData({...BLANK}); }} v="danger">Yes, clear everything</Btn>
            <Btn onClick={() => setAskClear(false)} v="secondary">No, keep my data</Btn>
          </div>
        )}
      </Card>}
    </div>
  );
}

// ── Root ─────────────────────────────────────────────────────────────────────
export default function Home() {
  const [tab, setTab] = useState("dashboard");
  const [data, setRawData] = useState(BLANK);
  const [loaded, setLoaded] = useState(false);
  // Undo and redo. Every change to the data goes through setData, which keeps the version before it.
  // Changes made within a second of each other (typing a number) count as one step. Loading from the cloud starts a fresh history.
  const hist = useRef({ past: [], future: [], lastAt: 0 });
  const dataRef = useRef(BLANK);
  const tabRef = useRef("dashboard");
  const [undoNote, setUndoNote] = useState(null);
  const noteTimer = useRef(null);
  dataRef.current = data;
  function showNote(note, ms) { clearTimeout(noteTimer.current); setUndoNote(note); noteTimer.current = setTimeout(function () { setUndoNote(null); }, ms || 6000); }
  const setData = useCallback(function (next) {
    setRawData(function (prev) {
      const val = typeof next === "function" ? next(prev) : next;
      if (val === prev) return prev;
      const h = hist.current, now = Date.now();
      const last = h.past[h.past.length - 1];
      if ((!last || last.data !== prev) && (now - h.lastAt > 1000 || !h.past.length)) {
        h.past.push({ data: prev, tab: tabRef.current });
        if (h.past.length > 100) h.past.shift();
      }
      h.lastAt = now; h.future = [];
      h.dropped = recordCount(val) < recordCount(prev);
      return val;
    });
  }, []);
  const undo = useCallback(function () {
    const h = hist.current;
    if (!h.past.length) return;
    const step = h.past.pop();
    h.future.push({ data: dataRef.current, tab: step.tab });
    h.lastAt = 0; h.dropped = false;
    setRawData(step.data);
    showNote({ text: "Undid the last change" + (step.tab !== tabRef.current ? " (it was on the " + tabName(step.tab) + " tab)" : "") + ".", redo: true }, 6000);
  }, []);
  const redo = useCallback(function () {
    const h = hist.current;
    if (!h.future.length) return;
    const step = h.future.pop();
    h.past.push({ data: dataRef.current, tab: step.tab });
    h.lastAt = 0; h.dropped = false;
    setRawData(step.data);
    showNote({ text: "Redid the change" + (step.tab !== tabRef.current ? " (on the " + tabName(step.tab) + " tab)" : "") + "." }, 4000);
  }, []);
  // After a delete, offer to put it back for a few seconds.
  useEffect(function () {
    if (hist.current.dropped) { hist.current.dropped = false; showNote({ text: "Deleted.", undo: true }, 7000); }
  }, [data]);
  // Cmd+Z or Ctrl+Z, when the cursor is not in a box (inside a box the browser's own undo applies to the typing).
  useEffect(function () {
    function onKey(e) {
      if (!(e.metaKey || e.ctrlKey) || String(e.key).toLowerCase() !== "z") return;
      const t = e.target, tag = t && t.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable)) return;
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    }
    window.addEventListener("keydown", onKey);
    return function () { window.removeEventListener("keydown", onKey); };
  }, [undo, redo]);
  const [syncState, setSyncState] = useState("loading");
  const [fcMonths, setFcMonths] = useState(FCN_DEFAULT);
  const [rpbOpen, setRpbOpen] = useState(false);
  const [syncMeta, setSyncMeta] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [userName, setUserName] = useState("");
  const [me, setMe] = useState(null);
  const saveRef = useRef(null);
  // Two people editing: every save says which saved version it started from. If someone else has saved since, the
  // server refuses, and this holds who and when so the person can choose which version to keep.
  const baseRef = useRef(null);
  const savingRef = useRef(false);
  const againRef = useRef(false);
  const justLoadedRef = useRef(false); // data that has just come from the cloud is not saved straight back
  const [conflict, setConflict] = useState(null);

  // Who is signed in. The server also stamps this name on every save.
  useEffect(function() {
    fetch("/api/account")
      .then(function(r) { if (r.status === 401) { window.location.href = "/login"; return null; } return r.json(); })
      .then(function(j) { if (j && j.user) { setMe(j.user); setUserName(j.user.name); } })
      .catch(function() {});
  }, []);

  async function handleSignOut() {
    try {
      await fetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "logout" }) });
    } catch(e) {}
    window.location.href = "/login";
  }

  const loadFromServer = useCallback(async function() {
    try {
      const res = await fetch("/api/data");
      if (res.status === 401) { window.location.href = "/login"; return; }
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      if (json.data) {
        hist.current = { past: [], future: [], lastAt: 0 };
        justLoadedRef.current = true;
        setRawData(safe(json.data));
        setSyncMeta(json.meta);
        baseRef.current = json.meta && json.meta.savedAt ? json.meta.savedAt : null;
        setConflict(null);
        setSyncState("saved");
      } else {
        setSyncState("unsaved");
      }
    } catch(e) {
      console.error("Load failed:", e);
      setSaveError("Load error: " + (e.message || "Unknown") + ". Check UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in Vercel Settings.");
      try {
        const local = localStorage.getItem("yachie-gms-local");
        if (local) setRawData(safe(JSON.parse(local)));
      } catch(e2) {}
      setSyncState("error");
    }
    setLoaded(true);
  }, []);

  useEffect(function() { loadFromServer(); }, [loadFromServer]);

  const saveToServer = useCallback(async function(force) {
    // One save at a time. A change made while a save is on its way is saved right after it.
    if (savingRef.current) { againRef.current = true; return; }
    savingRef.current = true;
    setSyncState("saving");
    try {
      const res = await fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: safe(dataRef.current), base: baseRef.current, force: force === true }),
      });
      if (res.status === 401) throw new Error("You are signed out. Open /login in a new tab, sign in, then press Save now here.");
      if (res.status === 409) {
        const j = await res.json();
        savingRef.current = false; againRef.current = false;
        setConflict(j.meta || {});
        setSyncState("conflict");
        return;
      }
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      baseRef.current = json.meta && json.meta.savedAt ? json.meta.savedAt : baseRef.current;
      setConflict(null);
      setSyncMeta(json.meta);
      setSyncState("saved");
    } catch(e) {
      console.error("Save failed:", e);
      setSyncState("error");
      setSaveError(e.message || "Unknown error");
    }
    savingRef.current = false;
    if (againRef.current) { againRef.current = false; saveToServer(); }
  }, []);

  useEffect(function() {
    if (!loaded) return;
    try { localStorage.setItem("yachie-gms-local", JSON.stringify(safe(data))); } catch(e) {}
    if (justLoadedRef.current) { justLoadedRef.current = false; clearTimeout(saveRef.current); return; }
    if (conflict) return; // nothing is saved over someone else's version until the person chooses
    setSyncState("unsaved");
    clearTimeout(saveRef.current);
    saveRef.current = setTimeout(saveToServer, 2000);
  }, [data, loaded]);

  const fc = useMemo(function() { return forecast(data, fcMonths); }, [data, fcMonths]);

  if (!loaded) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-50 text-gray-400">
        <div className="text-center"><div className="text-lg font-medium text-gray-600 mb-2">Yachie Lab GMS</div><div>Loading...</div></div>
      </div>
    );
  }

  const D = safe(data);
  const ag = D.grants.filter((g) => g && g.active);
  const total = ag.reduce((s, g) => s + (+g.totalAward || 0), 0);
  tabRef.current = tab;
  const TOOL_TABS = ["workday","report","settings"];
  const TABS = [["dashboard","Dashboard"],["grants","Grants"],["people","People"],["research","Research"],["students","Lab Members"],["applications","Applications"],["workday","Workday import"],["report","Quarterly report"],["settings","Settings"]];

  // What the system holds for one grant in one month, for the Workday comparison.
  // Runs the same forecast the dashboard uses, far enough out to cover today.
  function systemMonth(grantId, ym) {
    const gi = ag.findIndex((g) => g.id === grantId);
    if (gi < 0) return null;
    const [fy, fm] = FC0.split("-").map(Number);
    const [y, m] = ym.split("-").map(Number);
    const mi = (y - fy) * 12 + (m - fm);
    if (mi < 0) return null;
    const rows = forecast(data, Math.max(mi + 1, 1));
    const row = rows[mi];
    if (!row) return null;
    return { pers: row["p" + gi] || 0, res: row["r" + gi] || 0, idc: row["idc" + gi] || 0 };
  }
  function backupJson() {
    const blob = new Blob([JSON.stringify(safe(data), null, 2)], { type:"application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "gms-backup-before-import-" + new Date().toISOString().slice(0,19).replace(/[:T]/g,"-") + ".json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <Head>
        <title>{PAGE_TITLE}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#1e3a5f" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Yachie Lab GMS" />
        <link rel="apple-touch-icon" href="/icon-512.png" />
        <style>{`
          @media print {
            body * { visibility: hidden; }
            #scenario-print-area, #scenario-print-area * { visibility: visible; }
            #scenario-print-area { position: absolute; left: 0; top: 0; width: 100%; padding: 20px; }
            .no-print { display: none !important; }
          }
        `}</style>
      </Head>
      <div className="min-h-screen bg-gray-50">
        <div className="text-white" style={{background: HEADER_COLOR}}>
          <div className="px-5 pt-4">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="font-medium text-base">{LAB_NAME}: {LAB_SUBTITLE}</div>
              <div>
                {me && (
                  <div className="flex items-center justify-end gap-3 text-xs" style={{color:"rgba(255,255,255,0.8)"}}>
                    <span>Signed in as {me.name}</span>
                    <a href="/account" className="underline hover:text-white">Account</a>
                    <button onClick={handleSignOut} className="underline hover:text-white">Sign out</button>
                  </div>
                )}
                <SyncStatus state={syncState} meta={syncMeta} onSync={loadFromServer} onSave={saveToServer} onUndo={undo} onRedo={redo}
                  canUndo={hist.current.past.length > 0} canRedo={hist.current.future.length > 0}
                  undoTip={hist.current.past.length ? "Undo the last change (" + hist.current.past.length + " step" + (hist.current.past.length === 1 ? "" : "s") + " kept since this page was opened)" : "Nothing to undo yet"}
                  redoTip={hist.current.future.length ? "Put back what was just undone" : "Nothing to redo"} />
              </div>
            </div>
            <div className="text-blue-300 text-xs mt-1">{ag.length} active grant{ag.length!==1?"s":""} · {D.people.filter((p) => p.active).length} lab members · {f$(total)} total portfolio</div>
          </div>
          <div className="flex gap-0.5 px-4 pt-3 overflow-x-auto">
            {TABS.filter(([k]) => !TOOL_TABS.includes(k)).map(([k,l]) => (
              <button key={k} onClick={() => setTab(k)}
                style={tab!==k ? {color:"rgba(255,255,255,0.8)"} : {}}
                className={"px-4 py-2 text-sm rounded-t-md transition-colors whitespace-nowrap " + (tab===k?"bg-gray-50 text-blue-900 font-medium":"hover:bg-black/10")}>{l}</button>
            ))}
            <div className="flex-1 min-w-[16px]" />
            <span className="self-center text-[10px] uppercase tracking-wider pr-1 whitespace-nowrap" style={{color:"rgba(255,255,255,0.45)"}}>Tools</span>
            {TABS.filter(([k]) => TOOL_TABS.includes(k)).map(([k,l]) => (
              <button key={k} onClick={() => setTab(k)}
                style={tab!==k ? {color:"rgba(255,255,255,0.65)"} : {}}
                className={"px-3 py-2 text-xs rounded-t-md transition-colors whitespace-nowrap " + (tab===k?"bg-gray-50 text-blue-900 font-medium":"hover:bg-black/10")}>{l}</button>
            ))}
            <a href="/procurement?from=dashboard"
              style={{color:"rgba(255,255,255,0.65)"}}
              className="px-3 py-2 text-xs rounded-t-md transition-colors whitespace-nowrap hover:bg-black/10">
              Procurement ↗
            </a>
          </div>
        </div>
        <SyncBar state={syncState} onSync={loadFromServer} onSave={saveToServer} saveError={saveError} />
        {conflict && (
          <div role="alert" className="px-5 py-3 flex items-center justify-between gap-4 text-sm flex-wrap bg-amber-50 border-b border-amber-300 text-gray-900">
            <div>
              <span className="font-medium">{(conflict.savedBy || "Someone") + " saved a newer version" + (conflict.savedAt ? " at " + dateTime(conflict.savedAt) : "") + ", after you opened this page."}</span>{" "}
              Your latest changes are not saved yet. Choose which version to keep.
            </div>
            <div className="flex gap-2">
              <Btn onClick={loadFromServer} v="secondary" sm>Load their version (drops my unsaved changes)</Btn>
              <Btn onClick={() => saveToServer(true)} sm>Keep mine (replaces theirs)</Btn>
            </div>
          </div>
        )}
        {undoNote && (
          <div role="status" className="no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-lg bg-gray-900 text-white text-sm px-4 py-2 shadow-lg">
            <span>{undoNote.text}</span>
            {undoNote.undo && <button onClick={undo} className="font-medium underline">Undo</button>}
            {undoNote.redo && hist.current.future.length > 0 && <button onClick={redo} className="font-medium underline">Redo</button>}
            <button aria-label="Dismiss" onClick={() => setUndoNote(null)} className="text-gray-400 hover:text-white">×</button>
          </div>
        )}
        <div className="p-4">
          {tab==="dashboard" && <Dashboard data={data} fc={fc} fcMonths={fcMonths} setFcMonths={setFcMonths} goTab={setTab} />}
          {tab==="grants"    && rpbOpen && <RpbImport part="import" onClose={() => setRpbOpen(false)} data={D} setData={setData} fc0={FC0} makeId={uid} userName={userName} onBackup={backupJson} />}
          {tab==="grants"    && <Grants    data={data} setData={setData} fc={fc} onImportRpb={() => { setRpbOpen(true); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
          {tab==="grants"    && <RpbImport part="onfile" data={D} setData={setData} fc0={FC0} makeId={uid} userName={userName} onBackup={backupJson} />}
          {tab==="people"    && <People    data={data} setData={setData} />}
          {tab==="research"  && <Research  data={data} setData={setData} />}
          {tab==="students"  && <Students  data={data} />}
          {tab==="applications" && <Applications data={D} setData={setData} makeId={uid} userName={userName} />}
          {tab==="workday"   && <WorkdayImport data={D} setData={setData} cats={CATS} systemMonth={systemMonth} onBackup={backupJson} makeId={uid} userName={userName} />}
          {tab==="report"    && <QuarterlyReport data={D} setData={setData} forecastFn={(n) => forecast(data, n)} fc0={FC0} labName={LAB_NAME} userName={userName} />}
          {tab==="settings"  && <Settings  data={data} setData={setData} userName={userName} setUserName={setUserName} rpif={<RpifSettings data={D} setData={setData} makeId={uid} />} />}
        </div>
      </div>
      <div className="text-center py-3 text-xs text-gray-300 border-t border-gray-100 mt-4">
        Built with{" "}
        <a href="https://github.com/madhurangesa/lab-gms" target="_blank" rel="noopener noreferrer"
          className="text-gray-400 hover:text-gray-600 underline">
          Lab GMS
        </a>
        {" "}· Yachie Lab, UBC SBME · CC BY-NC 4.0
      </div>
    </>
  );
}
