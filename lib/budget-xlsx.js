/**
 * Lab GMS — budget workbook
 * lib/budget-xlsx.js
 *
 * Turns an application into an Excel workbook with live formulas:
 * Summary, Personnel, Non-personnel costs, Rules applied.
 * The Summary has one line per budget line of the funding program (for CIHR:
 * Research Staff, Trainees, Consumables and so on). People and costs are put
 * on a line with a drop-down. Tinted cells are inputs.
 * The written justification is a separate Word document (lib/budget-docx.js).
 */
import { writeXlsx, colName } from "./xlsx-write";
import { sponsorLabel } from "./budget";

const SPARE_PEOPLE = 4;   // empty rows left on the Personnel sheet for additions in Excel
const SPARE_COSTS = 8;    // empty rows left on the costs sheet
const COSTS = "'Non-personnel costs'";

function money(n) { return "$" + Math.round(n).toLocaleString("en-CA"); }
function pct(n) { return (Math.round(n * 1000) / 10) + "%"; }

export function buildBudgetWorkbook(app, program, calc, checks, meta) {
  const N = calc.years.length;
  const yearHeads = calc.years.map(function (y) { return { v: y.label + (y.months < 12 ? " (" + y.months + " mo)" : ""), s: "headR" }; });
  const widthsYears = calc.years.map(function () { return 14; });
  const personLines = calc.lines.person;
  const costLines = calc.lines.cost.concat(calc.offList);   // every line on offer, plus any in use that is not on the list
  const roundTo = calc.form.roundTo;
  const zeros = calc.years.map(function () { return 0; });

  // ---- Summary layout (rows), needed first so the drop-downs can point at the line names ----
  const S_P1 = 8, S_PN = S_P1 + personLines.length - 1;
  const S_C1 = S_PN + 1, S_CN = S_C1 + costLines.length - 1;
  const S_UNLISTED = S_CN + 1, S_DIRECT = S_UNLISTED + 1, S_RATE = S_DIRECT + 1, S_IND = S_RATE + 1, S_TOTAL = S_IND + 1;

  // ---- Personnel ----
  const P_FIRST = 6, P_Y = 8;                       // first data row; zero-based column of Year 1
  const pRowsN = calc.people.length + SPARE_PEOPLE;
  const P_TOTAL = P_FIRST + pRowsN;
  const pRows = [
    [{ v: "Personnel", s: "title" }],
    ["Annual salary increase", { v: (parseFloat(app.increase) || 0) / 100, s: "inputPct" }],
    [{ v: "Tinted cells are inputs. Pick each person's budget line from the drop-down. The empty rows are for people you add here.", s: "note" }],
    [],
    [{ v: "Name", s: "head" }, { v: "Role", s: "head" }, { v: "Budget line", s: "head" }, { v: "Monthly base", s: "headR" }, { v: "Benefits rate", s: "headR" }, { v: "Effort", s: "headR" },
      { v: "From year", s: "headR" }, { v: "To year", s: "headR" }].concat(yearHeads, [{ v: "Total", s: "headR" }]),
  ];
  for (let i = 0; i < pRowsN; i++) {
    const p = calc.people[i] || null;
    const r = P_FIRST + i;
    const row = p
      ? [p.label || "Person", p.role || "", p.line, { v: parseFloat(p.monthly) || 0, s: "input" }, { v: p.benefits ? (parseFloat(p.benefitsRate) || 0) : 0, s: "inputPct" }, { v: (parseFloat(p.pct) || 0) / 100, s: "inputPct" },
          Math.max(1, Math.round(parseFloat(p.fromYear) || 1)), Math.min(N, Math.round(parseFloat(p.toYear) || N))]
      : [null, null, null, { s: "input" }, { s: "inputPct" }, { s: "inputPct" }, null, null];
    calc.years.forEach(function (y, k) {
      const f = "IF(AND(" + (k + 1) + ">=G" + r + "," + (k + 1) + "<=H" + r + "),ROUND(D" + r + "*12*" + y.fraction + "*(1+E" + r + ")*F" + r + "*(1+$B$2)^" + k + ",0),0)";
      row.push({ v: p ? p.byYear[k] : 0, f: f, s: "money" });
    });
    row.push({ v: p ? p.total : 0, f: "SUM(" + colName(P_Y) + r + ":" + colName(P_Y + N - 1) + r + ")", s: "money" });
    pRows.push(row);
  }
  const pTotalRow = [{ v: "Total personnel", s: "bold" }];
  for (let c = 1; c < P_Y; c++) pTotalRow.push({ s: "bold" });
  for (let k = 0; k <= N; k++) {
    const c = colName(P_Y + k);
    pTotalRow.push({ v: k < N ? calc.personnel[k] : calc.sums.personnel, f: "SUM(" + c + P_FIRST + ":" + c + (P_TOTAL - 1) + ")", s: "moneyBold" });
  }
  pRows.push(pTotalRow);

  // ---- Non-personnel costs ----
  const O_FIRST = 5, O_Y = 2;
  const oRowsN = calc.costs.length + SPARE_COSTS;
  const O_TOTAL = O_FIRST + oRowsN;
  const oRows = [
    [{ v: "Non-personnel costs", s: "title" }],
    [{ v: "One line per cost. Pick the budget line from the drop-down. Tinted cells are inputs, and the empty rows are for costs you add here.", s: "note" }],
    [],
    [{ v: "Budget line", s: "head" }, { v: "Description", s: "head" }].concat(yearHeads, [{ v: "Total", s: "headR" }]),
  ];
  for (let i = 0; i < oRowsN; i++) {
    const c = calc.costs[i] || null;
    const r = O_FIRST + i;
    const row = c ? [c.category, c.description || ""] : [null, null];
    calc.years.forEach(function (y, k) { row.push(c ? { v: c.byYear[k], s: "input" } : { s: "input" }); });
    row.push({ v: c ? c.total : 0, f: "SUM(" + colName(O_Y) + r + ":" + colName(O_Y + N - 1) + r + ")", s: "money" });
    oRows.push(row);
  }
  const oTotalRow = [{ v: "Total non-personnel costs", s: "bold" }, { s: "bold" }];
  for (let k = 0; k <= N; k++) {
    const c = colName(O_Y + k);
    oTotalRow.push({ v: k < N ? calc.other[k] : calc.sums.other, f: "SUM(" + c + O_FIRST + ":" + c + (O_TOTAL - 1) + ")", s: "moneyBold" });
  }
  oRows.push(oTotalRow);

  // ---- Summary: one row per budget line ----
  const F = N + 2;   // zero-based column of the "sponsor form" figure, when the program rounds
  const period = N && calc.years[0].from ? calc.years[0].from + " to " + calc.years[N - 1].to + " (" + (parseInt(app.months, 10) || 0) + " months)" : (parseInt(app.months, 10) || 0) + " months";
  const head = [{ v: "Budget summary", s: "head" }].concat(yearHeads, [{ v: "Total", s: "headR" }]);
  if (roundTo) head.push({ v: "Sponsor form (rounded to " + money(roundTo) + ")", s: "headR" });
  const sRows = [
    [{ v: app.title || "Untitled application", s: "title" }],
    ["Funding program", program ? program.name : "Not chosen"],
    ["Funder", program ? (program.funder || "") : ""],
    ["Period", period],
    ["Prepared", (meta && meta.date) || "", (meta && meta.by) ? "by " + meta.by : ""],
    [],
    head,
  ];
  const across = function (r) { return "SUM(B" + r + ":" + colName(N) + r + ")"; };
  const rounded = function (r) { return "ROUND(" + colName(N + 1) + r + "/" + roundTo + ",0)*" + roundTo; };
  const formOf = function (v) { return roundTo ? Math.round(v / roundTo) * roundTo : v; };
  const lineRow = function (name, r, vals, rangeFor, style) {
    const row = [name];
    let tot = 0;
    for (let k = 0; k < N; k++) { tot += vals[k]; row.push({ v: vals[k], f: rangeFor(k, r), s: style || "money" }); }
    row.push({ v: tot, f: across(r), s: style || "money" });
    if (roundTo) row.push({ v: formOf(tot), f: rounded(r), s: style || "money" });
    return row;
  };
  personLines.forEach(function (l, i) {
    sRows.push(lineRow(l, S_P1 + i, calc.byLine[l] || zeros, function (k, r) {
      const c = colName(P_Y + k);
      return "SUMIF(Personnel!$C$" + P_FIRST + ":$C$" + (P_TOTAL - 1) + ",$A" + r + ",Personnel!" + c + "$" + P_FIRST + ":" + c + "$" + (P_TOTAL - 1) + ")";
    }));
  });
  costLines.forEach(function (l, i) {
    sRows.push(lineRow(l, S_C1 + i, calc.byCat[l] || zeros, function (k, r) {
      const c = colName(O_Y + k);
      return "SUMIF(" + COSTS + "!$A$" + O_FIRST + ":$A$" + (O_TOTAL - 1) + ",$A" + r + "," + COSTS + "!" + c + "$" + O_FIRST + ":" + c + "$" + (O_TOTAL - 1) + ")";
    }));
  });
  // People or costs put on a line that is not listed above still count, here.
  const unlisted = lineRow("Anything on a line not listed above", S_UNLISTED, zeros, function (k) {
    const c = colName(1 + k);
    return "Personnel!" + colName(P_Y + k) + P_TOTAL + "+" + COSTS + "!" + colName(O_Y + k) + O_TOTAL + "-SUM(" + c + S_P1 + ":" + c + S_CN + ")";
  });
  unlisted[0] = { v: "Anything on a line not listed above", s: "note" };
  sRows.push(unlisted);
  const directRow = [{ v: "Total direct costs", s: "bold" }], indRow = ["Indirect costs"], totalRow = [{ v: "Total request", s: "bold" }];
  for (let k = 0; k < N; k++) {
    const c = colName(1 + k);
    directRow.push({ v: calc.direct[k], f: "SUM(" + c + S_P1 + ":" + c + S_UNLISTED + ")", s: "moneyBold" });
    indRow.push({ v: calc.indirect[k], f: "ROUND(" + c + S_DIRECT + "*$B$" + S_RATE + ",0)", s: "money" });
    totalRow.push({ v: calc.total[k], f: c + S_DIRECT + "+" + c + S_IND, s: "moneyBold" });
  }
  directRow.push({ v: calc.sums.direct, f: across(S_DIRECT), s: "moneyBold" });
  indRow.push({ v: calc.sums.indirect, f: across(S_IND), s: "money" });
  totalRow.push({ v: calc.sums.total, f: across(S_TOTAL), s: "moneyBold" });
  if (roundTo) {
    const c = colName(F);
    directRow.push({ v: calc.form.direct, f: "SUM(" + c + S_P1 + ":" + c + S_UNLISTED + ")", s: "moneyBold" });
    indRow.push({ v: calc.form.indirect, f: rounded(S_IND), s: "money" });
    totalRow.push({ v: calc.form.total, f: c + S_DIRECT + "+" + c + S_IND, s: "moneyBold" });
  }
  sRows.push(directRow, ["Indirect cost rate", { v: calc.rate, s: "inputPct" }], indRow, totalRow);
  sRows.push([], [{ v: "Each budget line of the funding program is its own row. To move a person or a cost to another line, change its Budget line on the Personnel or Non-personnel costs sheet." +
    (roundTo ? " The last column is what goes on the sponsor's form: each line as a total for the whole term, rounded." : ""), s: "note" }]);

  // ---- Rules applied ----
  const rRows = [[{ v: "Rules applied", s: "title" }], [{ v: "From the funding program card in the Lab GMS. The sponsor's current guide always takes priority.", s: "note" }], []];
  const kv = function (k, v) { rRows.push([{ v: k, s: "wrap" }, { v: v === "" || v === null || v === undefined ? "Not set" : v, s: "wrap" }]); };
  if (program) {
    kv("Program", program.name); kv("Funder", program.funder); kv("Sponsor type (RPIF budget row)", sponsorLabel(program.sponsorType));
    kv("Personnel lines", personLines.join(", ")); kv("Cost lines", calc.lines.cost.join(", ") + (calc.lines.ownCost ? "" : " (the lab's general categories: this card has no lines of its own)"));
    kv("Rounding on the sponsor form", roundTo ? "Each line to the nearest " + money(roundTo) : "None");
    kv("Indirect costs", program.idcMode === "separate" ? pct(parseFloat(program.idcRate) || 0) + " of direct costs, added as its own line" : "None added");
    kv("Maximum total", parseFloat(program.maxTotal) ? money(parseFloat(program.maxTotal)) : "");
    kv("Maximum direct costs per year", parseFloat(program.maxDirectPerYear) ? money(parseFloat(program.maxDirectPerYear)) : "");
    kv("Maximum length", parseFloat(program.maxMonths) ? parseFloat(program.maxMonths) + " months" : "");
    kv("Lines marked not eligible", (program.ineligibleCats || []).join(", "));
    kv("Rules and notes", program.rules); kv("Source", program.sourceUrl); kv("Card last checked", program.checkedOn);
  } else {
    kv("Program", "No funding program was chosen, so no rules were applied.");
  }
  rRows.push([], [{ v: "Checks when this file was made", s: "head" }, { s: "head" }]);
  (checks || []).forEach(function (c) { rRows.push([{ v: c.level === "bad" ? "Over a limit" : c.level === "warn" ? "Check" : "Note", s: "wrap" }, { v: c.text, s: "wrap" }]); });

  return writeXlsx([
    { name: "Summary", cols: [38].concat(widthsYears, [15], roundTo ? [30] : []), rows: sRows },
    { name: "Personnel", cols: [30, 18, 20, 14, 13, 10, 10, 10].concat(widthsYears, [15]), rows: pRows, freeze: 5,
      validations: [{ sqref: "C" + P_FIRST + ":C" + (P_TOTAL - 1), formula: "Summary!$A$" + S_P1 + ":$A$" + S_PN }] },
    { name: "Non-personnel costs", cols: [30, 46].concat(widthsYears, [15]), rows: oRows, freeze: 4,
      validations: [{ sqref: "A" + O_FIRST + ":A" + (O_TOTAL - 1), formula: "Summary!$A$" + S_C1 + ":$A$" + S_CN }] },
    { name: "Rules applied", cols: [34, 100], rows: rRows },
  ]);
}
