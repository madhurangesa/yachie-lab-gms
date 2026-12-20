import { useState } from "react";
/**
 * Lab GMS — shared look for the newer pages
 * components/ui.js
 *
 * One place for how amounts are written and how tables and headings look,
 * so every tab reads the same way. The older tabs in pages/index.jsx use the
 * same values.
 */

/** Amount with cents, for checking against a document: $1,234.56 or -$1,234.56. */
export function money(n) {
  if (n === null || n === undefined || isNaN(n)) return "$0.00";
  const v = Math.round(+n * 100) / 100;
  const s = "$" + Math.abs(v).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return v < 0 ? "-" + s : s;
}
/** Whole dollars, for summaries: $1,235 or -$1,235. */
export function dollars(n) {
  if (n === null || n === undefined || isNaN(n)) return "$0";
  const v = Math.round(+n);
  const s = "$" + Math.abs(v).toLocaleString("en-CA");
  return v < 0 ? "-" + s : s;
}

// Tables
export const TH = "text-left text-xs font-medium text-gray-500 uppercase tracking-wide py-2 pr-3 border-b border-gray-200";
export const TH_R = TH + " text-right";
export const TD = "py-2 pr-3 text-sm text-gray-800 border-b border-gray-100 align-top";
export const TD_R = TD + " text-right tabular-nums whitespace-nowrap";

// Headings
export const CARD_TITLE = "text-base font-medium text-gray-700"; // the title of a card, same as the older tabs
export const SUB_TITLE = "text-sm font-medium text-gray-800";    // a section inside a card

/** Today's date as YYYY-MM-DD in the viewer's own time zone (not UTC, which runs a day ahead in the evening). */
export function localToday() {
  const d = new Date();
  const m = d.getMonth() + 1, day = d.getDate();
  return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
}

/**
 * Help that stays out of the way: a small link that opens the explanation only when asked.
 * Used wherever a card would otherwise carry a paragraph of instructions.
 */
export function Help({ children, label }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-2">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-xs text-blue-700 hover:underline">{open ? "Hide help" : (label || "How this works")}</button>
      {open && <div className="text-xs text-gray-600 mt-1 max-w-3xl leading-relaxed">{children}</div>}
    </div>
  );
}

/** One way to write a date and time everywhere: Dec 18, 2026, 8:18 PM. */
export function dateTime(v) {
  const d = new Date(v);
  if (isNaN(d)) return "";
  return d.toLocaleString("en-CA", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}


/* ── Order of lists ───────────────────────────────────────────────────────────
   People are listed the way HR lists them: by last name, then the rest of the name. The name is stored as typed
   ("Jun Wang"), so the last name is taken to be the last word, together with any particle before it
   ("de Boer", "van der Berg"). Titles are ignored. Inactive people go to the bottom. */
const NAME_TITLES = /^(dr|prof|professor|mr|mrs|ms|miss|mx)\.?\s+/i;
const NAME_PARTICLES = ["de", "del", "della", "der", "den", "di", "da", "dos", "das", "du", "la", "le", "van", "von", "bin", "ibn", "al", "el", "ter", "ten", "st", "st."];
export function lastNameKey(name) {
  let n = String(name || "").trim();
  while (NAME_TITLES.test(n)) n = n.replace(NAME_TITLES, "");
  const cut = n.indexOf(","); // "Wang, Jun" is already last name first
  if (cut > 0) return (n.slice(0, cut) + " " + n.slice(cut + 1)).replace(/\s+/g, " ").trim().toLowerCase();
  const words = n.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return n.toLowerCase();
  let i = words.length - 1;
  while (i > 1 && NAME_PARTICLES.indexOf(words[i - 1].toLowerCase()) >= 0) i--;
  return (words.slice(i).join(" ") + " " + words.slice(0, i).join(" ")).toLowerCase();
}
export function byLastName(a, b) {
  const ia = a && a.active === false ? 1 : 0, ib = b && b.active === false ? 1 : 0;
  if (ia !== ib) return ia - ib;
  return lastNameKey(a && (a.name || a.label)).localeCompare(lastNameKey(b && (b.name || b.label)), "en", { sensitivity: "base" });
}
/* Grants: active ones first, the soonest to end at the top (a grant past its end date that is still active comes
   first of all). Inactive grants go to the bottom, the most recently ended first. No end date sorts last in its group. */
export function byExpiry(a, b) {
  const ia = a && a.active ? 0 : 1, ib = b && b.active ? 0 : 1;
  if (ia !== ib) return ia - ib;
  const ea = (a && a.endDate) || "", eb = (b && b.endDate) || "";
  if (!ea || !eb) return ea ? -1 : eb ? 1 : String(a.code || "").localeCompare(String(b.code || ""));
  if (ea !== eb) return ia === 0 ? (ea < eb ? -1 : 1) : (ea > eb ? -1 : 1);
  return String(a.code || "").localeCompare(String(b.code || ""));
}
