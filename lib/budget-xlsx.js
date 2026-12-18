/**
 * Lab GMS — budget workbook
 * lib/budget-xlsx.js
 *
 * Turns an application into an Excel workbook with live formulas:
 * Summary, Personnel, Non-personnel costs, Rules applied.
 * Tinted cells are inputs. Change them in Excel and the totals follow.
 * Each budget category has its own line on the Summary, and the Category
 * column on the costs sheet is a drop-down of those categories.
 * The written justification is a separate Word document (lib/budget-docx.js).
 */
import { writeXlsx, colName } from "./xlsx-write";
import { sponsorLabel } from "./budget";

const SPARE_PEOPLE = 4;   // empty rows left on the Personnel sheet for additions in Excel
const SPARE_COSTS = 8;    // empty rows left on the costs sheet
const COSTS = "'Non-personnel costs'";

function money(n) { return "$" + Math.round(n).toLocaleString("en-CA"); }
function pct(n) { return (Math.round(n * 1000) / 10) + "%"; }

/** categories: the full budget category list, in the order to show. */
export function buildBudgetWorkbook(app, program, calc, checks, meta, categories) {
  const N = calc.years.length;
  const yearHeads = calc.years.map(function (y) { return { v: y.label + (y.months < 12 ? " (" + y.months + " mo)" : ""), s: "headR" }; });
  const widthsYears = calc.years.map(function () { return 14; });
  const lastYearCol = function (first) { return colName(first + N - 1); };

  // Every category on the list, plus any used on this application that is not on it.
  const cats = (categories || []).slice();
  calc.cats.forEach(function (c) { if (cats.indexOf(c) < 0) cats.push(c); });

  // ---- Personnel ----
  const P_FIRST = 6, P_Y = 7;                       // first data row; zero-based column of Year 1
  const pRowsN = calc.people.length + SPARE_PEOPLE;
  const P_TOTAL = P_FIRST + pRowsN;
  const pRows = [
    [{ v: "Personnel", s: "title" }],
    ["Annual salary increase", { v: (parseFloat(app.increase) || 0) / 100, s: "inputPct" }],
    [{ v: "Tinted cells are inputs. Change them and every total follows. The empty rows are for people you add here.", s: "note" }],
    [],
    [{ v: "Name", s: "head" }, { v: "Role", s: "head" }, { v: "Monthly base", s: "headR" }, { v: "Benefits rate", s: "headR" }, { v: "Effort", s: "headR" },
      { v: "From year", s: "headR" }, { v: "To year", s: "headR" }].concat(yearHeads, [{ v: "Total", s: "headR" }]),
  ];
  for (let i = 0; i < pRowsN; i++) {
    const p = calc.people[i] || null;
    const r = P_FIRST + i;
    const row = p
      ? [p.label || "Person", p.role || "", { v: parseFloat(p.monthly) || 0, s: "input" }, { v: p.benefits ? (parseFloat(p.benefitsRate) || 0) : 0, s: "inputPct" }, { v: (parseFloat(p.pct) || 0) / 100, s: "inputPct" },
          Math.max(1, Math.round(parseFloat(p.fromYear) || 1)), Math.min(N, Math.round(parseFloat(p.toYear) || N))]
      : [null, null, { s: "input" }, { s: "inputPct" }, { s: "inputPct" }, null, null];
    calc.years.forEach(function (y, k) {
      const f = "IF(AND(" + (k + 1) + ">=F" + r + "," + (k + 1) + "<=G" + r + "),ROUND(C" + r + "*12*" + y.fraction + "*(1+D" + r + ")*E" + r + "*(1+$B$2)^" + k + ",0),0)";
      row.push({ v: p ? p.byYear[k] : 0, f: f, s: "money" });
    });
    row.push({ v: p ? p.total : 0, f: "SUM(" + colName(P_Y) + r + ":" + lastYearCol(P_Y) + r + ")", s: "money" });
    pRows.push(row);
  }
  const pTotalRow = [{ v: "Total personnel", s: "bold" }, { s: "bold" }, { s: "bold" }, { s: "bold" }, { s: "bold" }, { s: "bold" }, { s: "bold" }];
  for (let k = 0; k <= N; k++) {
    const c = colName(P_Y + k);
    pTotalRow.push({ v: k < N ? calc.personnel[k] : calc.sums.personnel, f: "SUM(" + c + P_FIRST + ":" + c + (P_TOTAL - 1) + ")", s: "moneyBold" });
  }
  pRows.push(pTotalRow);

  // ---- Summary layout (needed now so the costs sheet can point its drop-down at the category names) ----
  const S_HEAD = 7, S_PERS = 8, S_CAT1 = 9;
  const S_CATN = S_CAT1 + cats.length - 1;
  const S_UNLISTED = S_CATN + 1, S_DIRECT = S_UNLISTED + 1, S_RATE = S_DIRECT + 1, S_IND = S_RATE + 1, S_TOTAL = S_IND + 1;

  // ---- Non-personnel costs ----
  const O_FIRST = 5, O_Y = 2;
  const oRowsN = calc.costs.length + SPARE_COSTS;
  const O_TOTAL = O_FIRST + oRowsN;
  const oRows = [
    [{ v: "Non-personnel costs", s: "title" }],
    [{ v: "One line per cost. Pick the category from the drop-down. Tinted cells are inputs, and the empty rows are for lines you add here.", s: "note" }],
    [],
    [{ v: "Category", s: "head" }, { v: "Description", s: "head" }].concat(yearHeads, [{ v: "Total", s: "headR" }]),
  ];
  for (let i = 0; i < oRowsN; i++) {
    const c = calc.costs[i] || null;
    const r = O_FIRST + i;
    const row = c ? [c.category || "Other", c.description || ""] : [null, null];
    calc.years.forEach(function (y, k) { row.push(c ? { v: c.byYear[k], s: "input" } : { s: "input" }); });
    row.push({ v: c ? c.total : 0, f: "SUM(" + colName(O_Y) + r + ":" + lastYearCol(O_Y) + r + ")", s: "money" });
    oRows.push(row);
  }
  const oTotalRow = [{ v: "Total non-personnel costs", s: "bold" }, { s: "bold" }];
  for (let k = 0; k <= N; k++) {
    const c = colName(O_Y + k);
    oTotalRow.push({ v: k < N ? calc.other[k] : calc.sums.other, f: "SUM(" + c + O_FIRST + ":" + c + (O_TOTAL - 1) + ")", s: "moneyBold" });
  }
  oRows.push(oTotalRow);

  // ---- Summary: one line per category ----
  const period = N && calc.years[0].from ? calc.years[0].from + " to " + calc.years[N - 1].to + " (" + (parseInt(app.months, 10) || 0) + " months)" : (parseInt(app.months, 10) || 0) + " months";
  const sRows = [
    [{ v: app.title || "Untitled application", s: "title" }],
    ["Funding program", program ? program.name : "Not chosen"],
    ["Funder", program ? (program.funder || "") : ""],
    ["Period", period],
    ["Prepared", (meta && meta.date) || "", (meta && meta.by) ? "by " + meta.by : ""],
    [],
    [{ v: "Budget summary", s: "head" }].concat(yearHeads, [{ v: "Total", s: "headR" }]),
  ];
  const across = function (r) { return "SUM(B" + r + ":" + colName(N) + r + ")"; };
  const persRow = ["Personnel"];
  for (let k = 0; k < N; k++) persRow.push({ v: calc.personnel[k], f: "Personnel!" + colName(P_Y + k) + P_TOTAL, s: "money" });
  persRow.push({ v: calc.sums.personnel, f: across(S_PERS), s: "money" });
  sRows.push(persRow);
  cats.forEach(function (cat, i) {
    const r = S_CAT1 + i;
    const vals = calc.byCat[cat] || calc.years.map(function () { return 0; });
    const row = [cat];
    for (let k = 0; k < N; k++) {
      const c = colName(O_Y + k);
      row.push({ v: vals[k], f: "SUMIF(" + COSTS + "!$A$" + O_FIRST + ":$A$" + (O_TOTAL - 1) + ",$A" + r + "," + COSTS + "!" + c + "$" + O_FIRST + ":" + c + "$" + (O_TOTAL - 1) + ")", s: "money" });
    }
    row.push({ v: vals.reduce(function (s, v) { return s + v; }, 0), f: across(r), s: "money" });
    sRows.push(row);
  });
  // Anything typed on the costs sheet under a category that is not on the list still counts, here.
  const unlistedRow = [{ v: "Any category not listed above", s: "note" }];
  for (let k = 0; k < N; k++) {
    const c = colName(1 + k);
    unlistedRow.push({ v: 0, f: COSTS + "!" + colName(O_Y + k) + O_TOTAL + "-SUM(" + c + S_CAT1 + ":" + c + S_CATN + ")", s: "money" });
  }
  unlistedRow.push({ v: 0, f: across(S_UNLISTED), s: "money" });
  const directRow = [{ v: "Total direct costs", s: "bold" }], indRow = ["Indirect costs"], totalRow = [{ v: "Total request", s: "bold" }];
  for (let k = 0; k < N; k++) {
    const c = colName(1 + k);
    directRow.push({ v: calc.direct[k], f: "SUM(" + c + S_PERS + ":" + c + S_UNLISTED + ")", s: "moneyBold" });
    indRow.push({ v: calc.indirect[k], f: "ROUND(" + c + S_DIRECT + "*$B$" + S_RATE + ",0)", s: "money" });
    totalRow.push({ v: calc.total[k], f: c + S_DIRECT + "+" + c + S_IND, s: "moneyBold" });
  }
  directRow.push({ v: calc.sums.direct, f: across(S_DIRECT), s: "moneyBold" });
  indRow.push({ v: calc.sums.indirect, f: across(S_IND), s: "money" });
  totalRow.push({ v: calc.sums.total, f: across(S_TOTAL), s: "moneyBold" });
  sRows.push(unlistedRow, directRow, ["Indirect cost rate", { v: calc.rate, s: "inputPct" }], indRow, totalRow);
  sRows.push([], [{ v: "Each category is its own line. To move a cost to another category, change its Category on the Non-personnel costs sheet.", s: "note" }]);

  // ---- Rules applied ----
  const rRows = [[{ v: "Rules applied", s: "title" }], [{ v: "From the funding program card in the Lab GMS. The sponsor's current guide always takes priority.", s: "note" }], []];
  const kv = function (k, v) { rRows.push([{ v: k, s: "wrap" }, { v: v === "" || v === null || v === undefined ? "Not set" : v, s: "wrap" }]); };
  if (program) {
    kv("Program", program.name); kv("Funder", program.funder); kv("Sponsor type (RPIF budget row)", sponsorLabel(program.sponsorType));
    kv("Indirect costs", program.idcMode === "separate" ? pct(parseFloat(program.idcRate) || 0) + " of direct costs, added as its own line" : "None added");
    kv("Maximum total", parseFloat(program.maxTotal) ? money(parseFloat(program.maxTotal)) : "");
    kv("Maximum direct costs per year", parseFloat(program.maxDirectPerYear) ? money(parseFloat(program.maxDirectPerYear)) : "");
    kv("Maximum length", parseFloat(program.maxMonths) ? parseFloat(program.maxMonths) + " months" : "");
    kv("Categories marked not eligible", (program.ineligibleCats || []).join(", "));
    kv("Rules and notes", program.rules); kv("Source", program.sourceUrl); kv("Card last checked", program.checkedOn);
  } else {
    kv("Program", "No funding program was chosen, so no rules were applied.");
  }
  rRows.push([], [{ v: "Checks when this file was made", s: "head" }, { s: "head" }]);
  (checks || []).forEach(function (c) { rRows.push([{ v: c.level === "bad" ? "Over a limit" : c.level === "warn" ? "Check" : "Note", s: "wrap" }, { v: c.text, s: "wrap" }]); });

  return writeXlsx([
    { name: "Summary", cols: [36].concat(widthsYears, [15]), rows: sRows },
    { name: "Personnel", cols: [30, 18, 14, 13, 10, 10, 10].concat(widthsYears, [15]), rows: pRows, freeze: 5 },
    { name: "Non-personnel costs", cols: [30, 46].concat(widthsYears, [15]), rows: oRows, freeze: 4,
      validations: [{ sqref: "A" + O_FIRST + ":A" + (O_TOTAL - 1), formula: "Summary!$A$" + S_CAT1 + ":$A$" + S_CATN }] },
    { name: "Rules applied", cols: [34, 100], rows: rRows },
  ]);
}
