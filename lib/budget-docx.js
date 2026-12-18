/**
 * Lab GMS — budget justification (Word)
 * lib/budget-docx.js
 *
 * Draft wording for an application's budget justification, laid out the way
 * the lab's past justifications are: personnel first, then each cost category
 * under its own heading, then the total. It is a starting point to edit in
 * Word. Years with no money are left out of the wording.
 */
import { writeDocx } from "./docx-write";

function money(n) { return "$" + Math.round(n).toLocaleString("en-CA"); }
function pct(n) { return (Math.round(n * 1000) / 10) + "%"; }
function listAnd(a) { return a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }

/** "$45,000 in Year 1, $46,000 in Year 2, $91,000 in total", skipping empty years. */
function byYearText(years, vals) {
  const parts = [];
  years.forEach(function (y, i) { if (vals[i]) parts.push(money(vals[i]) + " in " + y.label); });
  const total = vals.reduce(function (s, v) { return s + v; }, 0);
  if (parts.length === 0) return "No amount is requested";
  if (parts.length === 1) return parts[0];
  return parts.join(", ") + ", " + money(total) + " in total";
}
/** The figure that goes on the sponsor's form for a line, when the program rounds. */
function formText(calc, name, vals) {
  const row = calc.rows.find(function (r) { return r.name === name; });
  const total = vals.reduce(function (s, v) { return s + v; }, 0);
  return money(row && calc.form.roundTo ? row.form : total);
}
function yearSpan(p, N) {
  const from = Math.max(1, Math.round(parseFloat(p.fromYear) || 1)), to = Math.min(N, Math.round(parseFloat(p.toYear) || N));
  return from === to ? "Year " + from : "Years " + from + " to " + to;
}

export function buildJustificationBlocks(app, program, calc, meta) {
  const N = calc.years.length;
  const months = parseInt(app.months, 10) || 0;
  const blocks = [];
  const p = function (text) { blocks.push({ type: "p", text: text }); };
  const share = function (v) { return calc.sums.total ? Math.round((v / calc.sums.total) * 100) + "%" : "0%"; };

  blocks.push({ type: "title", text: "Budget Justification" });
  blocks.push({ type: "p", runs: [{ text: app.title || "Untitled application", bold: true }] });
  blocks.push({ type: "small", text: (program ? program.name + ". " : "") + (N && calc.years[0].from ? calc.years[0].from + " to " + calc.years[N - 1].to + ", " : "") + months + " months. Draft prepared " + ((meta && meta.date) || "") + ((meta && meta.by) ? " by " + meta.by : "") + ". Edit before submitting." });

  // 1. Personnel
  blocks.push({ type: "h1", text: "1. Personnel" });
  if (!calc.people.length) p("No personnel costs are requested.");
  else {
    p("Personnel costs total " + money(calc.sums.personnel) + ", being " + byYearText(calc.years, calc.personnel).replace(/, \$[\d,]+ in total$/, "") + ", or " + share(calc.sums.personnel) + " of the request." +
      (parseFloat(app.increase) ? " Salaries and stipends include a " + parseFloat(app.increase) + "% annual increase." : ""));
    const personPara = function (x) {
      const ben = x.benefits && parseFloat(x.benefitsRate) ? " with benefits at " + pct(parseFloat(x.benefitsRate)) : ", with no benefits charged";
      blocks.push({ type: "p", runs: [
        { text: (x.label || "Person") + (x.role ? ", " + x.role : "") + ", " + (parseFloat(x.pct) || 0) + "% effort, " + yearSpan(x, N) + ". ", bold: true },
        { text: byYearText(calc.years, x.byYear) + ". Calculated from " + money((parseFloat(x.monthly) || 0) * 12) + " per year" + ben + "." },
      ] });
    };
    // With more than one personnel line on the sponsor's form (CIHR: Research Staff, Trainees), people are grouped under each.
    if (calc.lines.person.length > 1) {
      calc.lines.person.forEach(function (line) {
        const group = calc.people.filter(function (x) { return x.line === line; });
        blocks.push({ type: "h2", text: line + ": " + formText(calc, line, calc.byLine[line]) });
        if (!group.length) p("No amount is requested on this line.");
        group.forEach(personPara);
      });
    } else calc.people.forEach(personPara);
  }

  // 2. Non-personnel, one heading per category, in the order of the category list
  blocks.push({ type: "h1", text: "2. Non-personnel costs" });
  const order = calc.cats.filter(function (c) { return calc.byCat[c].some(Boolean) || calc.lines.ownCost; });
  if (!order.length) p("No non-personnel costs are requested.");
  else {
    p("Non-personnel costs total " + money(calc.sums.other) + ", or " + share(calc.sums.other) + " of the request.");
    order.forEach(function (cat) {
      blocks.push({ type: "h2", text: calc.form.roundTo ? cat + ": " + formText(calc, cat, calc.byCat[cat]) : cat });
      const lines = calc.costs.filter(function (c) { return (c.category || "Other") === cat; });
      const descs = lines.map(function (c) { return (c.description || "").trim(); }).filter(Boolean);
      p(byYearText(calc.years, calc.byCat[cat]) + "." + (descs.length ? " " + listAnd(descs).replace(/\.$/, "") + "." : ""));
      if (lines.length > 1) lines.forEach(function (c) { if ((c.description || "").trim()) p((c.description || "").trim().replace(/\.$/, "") + ": " + byYearText(calc.years, c.byYear) + "."); });
    });
  }

  // 3. Indirect costs and the total
  blocks.push({ type: "h1", text: "3. Indirect costs and total request" });
  if (calc.rate) p("Indirect costs of " + money(calc.sums.indirect) + " are included at " + pct(calc.rate) + " of direct costs.");
  else p("Indirect costs are not requested" + (program ? ", as they are not added under this program" : "") + ".");
  blocks.push({ type: "p", runs: [{ text: "Total request: ", bold: true }, { text: byYearText(calc.years, calc.total).replace(/, (\$[\d,]+) in total$/, ", giving $1") + (calc.total.filter(Boolean).length > 1 ? "" : "") + (parseFloat(program && program.maxTotal) ? " against the program maximum of " + money(parseFloat(program.maxTotal)) : "") + "." +
    (calc.form.roundTo ? " On the sponsor's form, with each line rounded to " + money(calc.form.roundTo) + ", the total is " + money(calc.form.total) + "." : "") }] });
  return blocks;
}

export function buildJustificationDocx(app, program, calc, meta) {
  return writeDocx(buildJustificationBlocks(app, program, calc, meta));
}
