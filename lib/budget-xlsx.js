/**
 * Lab GMS — budget workbook
 * lib/budget-xlsx.js
 *
 * Turns an application into an Excel workbook with live formulas:
 * Summary, Personnel, Other costs, Justification, Rules applied.
 * Tinted cells are inputs. Change them in Excel and the totals follow.
 */
import { writeXlsx, colName } from "./xlsx-write";
import { sponsorLabel } from "./budget";

function money(n) { return "$" + Math.round(n).toLocaleString("en-CA"); }
function pct(n) { return (Math.round(n * 1000) / 10) + "%"; }

export function buildBudgetWorkbook(app, program, calc, checks, meta) {
  const N = calc.years.length;
  const yearHeads = calc.years.map(function (y) { return { v: y.label + (y.months < 12 ? " (" + y.months + " mo)" : ""), s: "headR" }; });
  const widthsYears = calc.years.map(function () { return 14; });

  // ---- Personnel ----
  const P_HEAD = 5, P_FIRST = 6;
  const yCol = function (i) { return 7 + i; };           // zero-based column of Year i+1
  const pTotCol = 7 + N;
  const pRows = [
    [{ v: "Personnel", s: "title" }],
    ["Annual salary increase", { v: (parseFloat(app.increase) || 0) / 100, s: "inputPct" }],
    [{ v: "Tinted cells are inputs. Change them and every total follows.", s: "note" }],
    [],
    [{ v: "Name", s: "head" }, { v: "Role", s: "head" }, { v: "Monthly base", s: "headR" }, { v: "Benefits rate", s: "headR" }, { v: "Effort", s: "headR" },
      { v: "From year", s: "headR" }, { v: "To year", s: "headR" }].concat(yearHeads, [{ v: "Total", s: "headR" }]),
  ];
  calc.people.forEach(function (p, i) {
    const r = P_FIRST + i;
    const from = Math.max(1, Math.round(parseFloat(p.fromYear) || 1));
    const to = Math.min(N, Math.round(parseFloat(p.toYear) || N));
    const row = [p.label || "Person", p.role || "", { v: parseFloat(p.monthly) || 0, s: "input" }, { v: p.benefits ? (parseFloat(p.benefitsRate) || 0) : 0, s: "inputPct" },
      { v: (parseFloat(p.pct) || 0) / 100, s: "inputPct" }, from, to];
    calc.years.forEach(function (y, k) {
      const f = "IF(AND(" + (k + 1) + ">=F" + r + "," + (k + 1) + "<=G" + r + "),ROUND(C" + r + "*12*" + y.fraction + "*(1+D" + r + ")*E" + r + "*(1+$B$2)^" + k + ",0),0)";
      row.push({ v: p.byYear[k], f: f, s: "money" });
    });
    row.push({ v: p.total, f: "SUM(" + colName(yCol(0)) + r + ":" + colName(yCol(N - 1)) + r + ")", s: "money" });
    pRows.push(row);
  });
  const P_TOTAL = P_FIRST + calc.people.length;
  const pTotalRow = [{ v: "Total personnel", s: "bold" }, { s: "bold" }, { s: "bold" }, { s: "bold" }, { s: "bold" }, { s: "bold" }, { s: "bold" }];
  for (let k = 0; k <= N; k++) {
    const c = colName(k < N ? yCol(k) : pTotCol);
    const v = k < N ? calc.personnel[k] : calc.sums.personnel;
    pTotalRow.push(calc.people.length ? { v: v, f: "SUM(" + c + P_FIRST + ":" + c + (P_TOTAL - 1) + ")", s: "moneyBold" } : { v: 0, s: "moneyBold" });
  }
  pRows.push(pTotalRow);

  // ---- Other costs ----
  const O_FIRST = 5;
  const oRows = [
    [{ v: "Other costs", s: "title" }],
    [{ v: "One line per cost. Tinted cells are inputs.", s: "note" }],
    [],
    [{ v: "Category", s: "head" }, { v: "Description", s: "head" }].concat(yearHeads, [{ v: "Total", s: "headR" }]),
  ];
  calc.costs.forEach(function (c, i) {
    const r = O_FIRST + i;
    const row = [c.category || "General", c.description || ""];
    calc.years.forEach(function (y, k) { row.push({ v: c.byYear[k], s: "input" }); });
    row.push({ v: c.total, f: "SUM(" + colName(2) + r + ":" + colName(1 + N) + r + ")", s: "money" });
    oRows.push(row);
  });
  const O_TOTAL = O_FIRST + calc.costs.length;
  const oTotalRow = [{ v: "Total other costs", s: "bold" }, { s: "bold" }];
  for (let k = 0; k <= N; k++) {
    const c = colName(2 + k);
    const v = k < N ? calc.other[k] : calc.sums.other;
    oTotalRow.push(calc.costs.length ? { v: v, f: "SUM(" + c + O_FIRST + ":" + c + (O_TOTAL - 1) + ")", s: "moneyBold" } : { v: 0, s: "moneyBold" });
  }
  oRows.push(oTotalRow);

  // ---- Summary ----
  const period = calc.years.length && calc.years[0].from ? calc.years[0].from + " to " + calc.years[N - 1].to + " (" + (parseInt(app.months, 10) || 0) + " months)" : (parseInt(app.months, 10) || 0) + " months";
  const sRows = [
    [{ v: app.title || "Untitled application", s: "title" }],
    ["Funding program", program ? program.name : "Not chosen"],
    ["Funder", program ? (program.funder || "") : ""],
    ["Period", period],
    ["Prepared", (meta && meta.date) || "", (meta && meta.by) ? "by " + meta.by : ""],
    [],
    [{ v: "Budget summary", s: "head" }].concat(yearHeads, [{ v: "Total", s: "headR" }]),
  ];
  const S_PERS = 8, S_OTHER = 9;
  const acrossSum = function (r) { return "SUM(B" + r + ":" + colName(N) + r + ")"; };
  const persRow = ["Personnel"], otherRow = ["Other costs"];
  for (let k = 0; k < N; k++) {
    persRow.push({ v: calc.personnel[k], f: "Personnel!" + colName(yCol(k)) + P_TOTAL, s: "money" });
    otherRow.push({ v: calc.other[k], f: "'Other costs'!" + colName(2 + k) + O_TOTAL, s: "money" });
  }
  persRow.push({ v: calc.sums.personnel, f: acrossSum(S_PERS), s: "money" });
  otherRow.push({ v: calc.sums.other, f: acrossSum(S_OTHER), s: "money" });
  sRows.push(persRow, otherRow);
  calc.cats.forEach(function (cat) {
    const r = sRows.length + 1;
    const row = [{ v: "   of which " + cat, s: "note" }];
    for (let k = 0; k < N; k++) {
      const c = colName(2 + k);
      row.push(calc.costs.length
        ? { v: calc.byCat[cat][k], f: "SUMIF('Other costs'!$A$" + O_FIRST + ":$A$" + (O_TOTAL - 1) + ",\"" + cat.replace(/"/g, '""') + "\",'Other costs'!" + c + "$" + O_FIRST + ":" + c + "$" + (O_TOTAL - 1) + ")", s: "money" }
        : { v: 0, s: "money" });
    }
    row.push({ v: calc.byCat[cat].reduce(function (s, v) { return s + v; }, 0), f: acrossSum(r), s: "money" });
    sRows.push(row);
  });
  const S_DIRECT = sRows.length + 1, S_RATE = S_DIRECT + 1, S_IND = S_DIRECT + 2, S_TOTAL = S_DIRECT + 3;
  const directRow = [{ v: "Total direct costs", s: "bold" }], indRow = ["Indirect costs"], totalRow = [{ v: "Total request", s: "bold" }];
  for (let k = 0; k < N; k++) {
    const c = colName(1 + k);
    directRow.push({ v: calc.direct[k], f: c + S_PERS + "+" + c + S_OTHER, s: "moneyBold" });
    indRow.push({ v: calc.indirect[k], f: "ROUND(" + c + S_DIRECT + "*$B$" + S_RATE + ",0)", s: "money" });
    totalRow.push({ v: calc.total[k], f: c + S_DIRECT + "+" + c + S_IND, s: "moneyBold" });
  }
  directRow.push({ v: calc.sums.direct, f: acrossSum(S_DIRECT), s: "moneyBold" });
  indRow.push({ v: calc.sums.indirect, f: acrossSum(S_IND), s: "money" });
  totalRow.push({ v: calc.sums.total, f: acrossSum(S_TOTAL), s: "moneyBold" });
  sRows.push(directRow, ["Indirect cost rate", { v: calc.rate, s: "inputPct" }], indRow, totalRow);
  sRows.push([], [{ v: "The category lines are a breakdown of Other costs. If you add a new category on the Other costs sheet, it is counted in the totals but does not get its own line here.", s: "note" }]);

  // ---- Justification (draft wording) ----
  const jRows = [[{ v: "Budget justification (draft wording)", s: "title" }], [{ v: "A starting point to edit. The amounts are as calculated when this file was made.", s: "note" }], []];
  if (calc.people.length) jRows.push([{ v: "Personnel", s: "head" }]);
  calc.people.forEach(function (p) {
    const from = Math.max(1, Math.round(parseFloat(p.fromYear) || 1)), to = Math.min(N, Math.round(parseFloat(p.toYear) || N));
    const ben = p.benefits && parseFloat(p.benefitsRate) ? " plus " + pct(parseFloat(p.benefitsRate)) + " benefits" : "";
    const inc = parseFloat(app.increase) ? ", with a " + (parseFloat(app.increase)) + "% annual increase" : "";
    jRows.push([{ v: (p.label || "Person") + (p.role ? " (" + p.role + ")" : "") + ": " + money(p.total) + ". " + (parseFloat(p.pct) || 0) + "% effort, " + (from === to ? "year " + from : "years " + from + " to " + to) +
      ". Based on " + money(parseFloat(p.monthly) || 0) + " per month" + ben + inc + ".", s: "wrap" }]);
  });
  if (calc.costs.length) jRows.push([], [{ v: "Other costs", s: "head" }]);
  calc.costs.forEach(function (c) {
    jRows.push([{ v: (c.category || "General") + (c.description ? ", " + c.description : "") + ": " + money(c.total) + " (" + calc.years.map(function (y, k) { return y.label + " " + money(c.byYear[k]); }).join(", ") + ").", s: "wrap" }]);
  });
  if (calc.rate) jRows.push([], [{ v: "Indirect costs", s: "head" }], [{ v: "Indirect costs of " + money(calc.sums.indirect) + " at " + pct(calc.rate) + " of direct costs.", s: "wrap" }]);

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
    { name: "Summary", cols: [34].concat(widthsYears, [15]), rows: sRows },
    { name: "Personnel", cols: [28, 18, 14, 13, 10, 10, 10].concat(widthsYears, [15]), rows: pRows, freeze: P_HEAD },
    { name: "Other costs", cols: [26, 40].concat(widthsYears, [15]), rows: oRows, freeze: 4 },
    { name: "Justification", cols: [110], rows: jRows },
    { name: "Rules applied", cols: [34, 100], rows: rRows },
  ]);
}
