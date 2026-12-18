/**
 * Lab GMS — grant application budgets
 * lib/budget.js
 *
 * Pure functions. An application is a planned grant: people, costs and a
 * funding program. calcBudget() works out the numbers, checkBudget() compares
 * them with the program's rules. Nothing here saves anything, and a planned
 * application never touches real grant balances.
 */

function pad2(n) { return (n < 10 ? "0" : "") + n; }
function num(v) { const n = parseFloat(v); return isNaN(n) ? 0 : n; }

/**
 * Starting list of budget categories, drawn from the lab's past budgets
 * (SCN, NSERC Discovery, Nakatani, NIH). Sponsor forms use broad categories
 * like these, not the detailed ones on the Research tab. The list is editable.
 */
export const DEFAULT_BUDGET_CATS = [
  "Consumables", "Services", "Equipment", "Animals", "Travel", "Publication and dissemination",
  "Computing and data storage", "Memberships", "Consultants", "Subawards", "Tuition", "Other",
];
/** The categories in use: the saved list, or the starting list when none is saved yet. */
export function budgetCats(data) {
  const list = data && Array.isArray(data.budgetCats) ? data.budgetCats.filter(function (c) { return c && String(c).trim(); }) : [];
  return list.length ? list : DEFAULT_BUDGET_CATS.slice();
}

export const SPONSOR_TYPES = [
  ["government", "Government"],
  ["nonprofit", "Non-profit"],
  ["industry", "Industry"],
  ["internal", "UBC internal"],
];
export function sponsorLabel(t) { const f = SPONSOR_TYPES.find(function (s) { return s[0] === t; }); return f ? f[1] : "Not set"; }

/**
 * Starter program cards. Each carries the page it came from and the date it
 * was checked. They are a checklist to speed things up: the sponsor's current
 * guide always wins.
 */
export const STARTER_PROGRAMS = [
  {
    key: "cihr-project", name: "CIHR Project Grant", funder: "Canadian Institutes of Health Research (CIHR)", program: "Project Grant",
    sponsorType: "government", idcRate: 0, idcMode: "none", maxTotal: "", maxDirectPerYear: "", maxMonths: 60, piSalary: false, ineligibleCats: [],
    personLines: ["Research Staff", "Trainees"], costLines: ["Consumables", "Non-consumables", "Knowledge Translation", "Other"], roundTo: 1000,
    rules: "The ResearchNet budget has six lines: Research Staff, Trainees, Consumables, Non-consumables, Knowledge Translation and Other. Each is a total for the whole term, rounded to a multiple of $1,000. Follow the Tri-Agency Guide on Financial Administration: costs must be direct costs of the funded research. No salary for the grant holder. Salaries and stipends for trainees and staff follow UBC policy, and UBC's share of benefits is eligible. No indirect costs: UBC recovers them through the federal Research Support Fund.",
    sourceUrl: "https://nserc-crsng.canada.ca/en/funding/research-partnerships-and-collaborations/inter-agency/tri-agency-financial-administration-1", checkedOn: "2026-12-18",
  },
  {
    key: "nserc-discovery", name: "NSERC Discovery Grant", funder: "Natural Sciences and Engineering Research Council (NSERC)", program: "Discovery Grant",
    sponsorType: "government", idcRate: 0, idcMode: "none", maxTotal: "", maxDirectPerYear: "", maxMonths: 60, piSalary: false, ineligibleCats: [],
    personLines: ["Salaries and benefits"], costLines: ["Equipment or facility", "Materials and supplies", "Travel", "Dissemination costs", "Other"], roundTo: 0,
    rules: "Budget lines follow the NSERC proposed expenditures form: check them against the current form. Follow the Tri-Agency Guide on Financial Administration: costs must be direct costs of the funded research. No salary for the grant holder. No indirect costs: UBC recovers them through the federal Research Support Fund.",
    sourceUrl: "https://nserc-crsng.canada.ca/en/funding/research-partnerships-and-collaborations/inter-agency/tri-agency-financial-administration-1", checkedOn: "2026-12-18",
  },
  {
    key: "scn-impact", name: "SCN Impact Award", funder: "Stem Cell Network (SCN)", program: "Impact Award",
    sponsorType: "nonprofit", idcRate: 0, idcMode: "none", maxTotal: 290000, maxDirectPerYear: "", maxMonths: 22, piSalary: false, ineligibleCats: [],
    personLines: ["Personnel"], costLines: ["Equipment", "Consumables", "Services", "Travel", "Other Expenses"], roundTo: 0,
    rules: "Maximum $290,000 over 22 months for a standard award ($348,000 for a joint-funded award). Expenses follow the Tri-Agency financial guidelines. Investigator salaries and indirect costs are not eligible. Check the sponsor row on the RPIF with Research Services.",
    sourceUrl: "https://stemcellnetwork.ca/resources/researchers/", checkedOn: "2026-12-18",
  },
  {
    key: "nfrf-exploration", name: "New Frontiers Exploration", funder: "New Frontiers in Research Fund (NFRF)", program: "Exploration",
    sponsorType: "government", idcRate: 0.25, idcMode: "separate", maxTotal: "", maxDirectPerYear: 100000, maxMonths: 24, piSalary: false, ineligibleCats: [],
    rules: "Direct costs up to $100,000 per year for up to two years. Indirect costs up to 25% of direct costs may be requested, and they are part of the award value (up to $125,000 per year in total). The team needs a nominated PI plus a co-PI or co-applicant. UBC asks applicants to contact Research Services about indirect costs on this program.",
    sourceUrl: "https://sshrc-crsh.canada.ca/funding-financement/nfrf-fnfr/exploration/2026/competition-concours-eng.aspx", checkedOn: "2026-12-18",
  },
  {
    key: "genome-bc", name: "Genome BC", funder: "Genome British Columbia", program: "",
    sponsorType: "nonprofit", idcRate: 0, idcMode: "none", maxTotal: "", maxDirectPerYear: "", maxMonths: "", piSalary: false, ineligibleCats: [],
    rules: "Rules differ for each Genome BC program. Fill in the amount, length, eligible costs and any holdback from the program's own guide before using this card.",
    sourceUrl: "https://www.genomebc.ca/", checkedOn: "",
  },
  {
    key: "mshrbc-trainee", name: "Health Research BC Research Trainee", funder: "Michael Smith Health Research BC", program: "Research Trainee",
    sponsorType: "nonprofit", idcRate: 0, idcMode: "none", maxTotal: "", maxDirectPerYear: 64500, maxMonths: 36, piSalary: false, ineligibleCats: [],
    rules: "Stipend of $60,000 per year, inclusive of benefits, for up to three years. Research and travel allowance of $4,500 per year, paid to the supervisor's research account. Salaries cannot be paid from the allowance. This is a trainee award, so the fellow's name goes on the RPIF.",
    sourceUrl: "https://healthresearchbc.ca/wp-content/uploads/2025/11/2026_Research_Trainee_Guidelines.pdf", checkedOn: "2026-12-18",
  },
  {
    key: "mitacs-accelerate", name: "Mitacs Accelerate", funder: "Mitacs", program: "Accelerate",
    sponsorType: "nonprofit", idcRate: 0, idcMode: "none", maxTotal: "", maxDirectPerYear: "", maxMonths: "", piSalary: false, ineligibleCats: [],
    rules: "$15,000 per internship unit of four or six months ($7,500 from the partner, $7,500 from Mitacs). The intern must receive at least $10,000 per unit as stipend or salary. Postdoctoral units are $20,000 ($10,000 from the partner). Research funds follow Tri-Agency eligible expenses. The program page does not state an overhead rate: check the Mitacs Use of Funds policy.",
    sourceUrl: "https://www.mitacs.ca/en/programs/accelerate", checkedOn: "2026-12-18",
  },
  {
    key: "industry-contract", name: "Industry contract", funder: "", program: "",
    sponsorType: "industry", idcRate: 0.4, idcMode: "separate", maxTotal: "", maxDirectPerYear: "", maxMonths: "", piSalary: false, ineligibleCats: [],
    rules: "UBC's indirect cost rate on industry funding is 40% of all direct costs. Industry agreements go through Innovation UBC, not Research Services. If the sponsor publishes a different rate, that rate is used.",
    sourceUrl: "https://ors.ubc.ca/node/709", checkedOn: "2026-12-18",
  },
];

function cleanList(a) {
  const seen = {}, out = [];
  (Array.isArray(a) ? a : []).forEach(function (x) { const v = String(x || "").trim(); if (v && !seen[v.toLowerCase()]) { seen[v.toLowerCase()] = true; out.push(v); } });
  return out;
}
/**
 * The budget lines an application on this program uses.
 * A program card can carry the sponsor's own lines (CIHR: Research Staff, Trainees, Consumables...).
 * A card with none uses one Personnel line and the lab's general budget categories.
 * A starter card made before lines existed picks up the starter's lines until it is edited.
 */
export function programLines(program, data) {
  let person = cleanList(program && program.personLines), cost = cleanList(program && program.costLines);
  let roundTo = program ? num(program.roundTo) : 0;
  if (program && program.key && program.personLines === undefined && program.costLines === undefined) {
    const st = STARTER_PROGRAMS.find(function (x) { return x.key === program.key; });
    if (st) { person = cleanList(st.personLines); cost = cleanList(st.costLines); if (program.roundTo === undefined) roundTo = num(st.roundTo); }
  }
  const own = cost.length > 0;
  return { person: person.length ? person : ["Personnel"], cost: own ? cost : budgetCats(data), ownCost: own, ownPerson: person.length > 0, roundTo: roundTo };
}
/** Which personnel line a role belongs on, as a starting guess: trainees to a trainee line, everyone else to a staff line. */
export function guessPersonLine(role, lines) {
  if (!lines || lines.length <= 1) return (lines && lines[0]) || "Personnel";
  const trainee = /student|postdoc|post-doc|fellow|trainee|undergrad|msc|phd/i.test(role || "");
  const hit = lines.find(function (l) { return trainee ? /train|student|fellow|hqp/i.test(l) : /staff|personnel|salar|technic|associate|professional/i.test(l); });
  return hit || lines[0];
}

/** True when a program card has not been checked for over a year (or never). */
export function programStale(p, today) {
  if (!p || !p.checkedOn) return true;
  const d = new Date(p.checkedOn + "T00:00:00Z");
  const t = new Date((today || new Date().toISOString().slice(0, 10)) + "T00:00:00Z");
  return (t - d) / 86400000 > 365;
}

/** Budget years of an application: Year 1 starts at the start month. The last year can be short. */
export function yearsOf(app) {
  const months = Math.max(1, Math.round(num(app.months) || 12));
  const start = /^\d{4}-\d{2}/.test(app.start || "") ? app.start.slice(0, 7) : "";
  const out = [];
  for (let i = 0; i * 12 < months; i++) {
    const len = Math.min(12, months - i * 12);
    let from = "", to = "";
    if (start) {
      const y = +start.slice(0, 4), m = +start.slice(5, 7);
      const a = y * 12 + (m - 1) + i * 12, b = a + len - 1;
      from = Math.floor(a / 12) + "-" + pad2((a % 12) + 1);
      to = Math.floor(b / 12) + "-" + pad2((b % 12) + 1);
    }
    out.push({ index: i, label: "Year " + (i + 1), months: len, fraction: len / 12, from: from, to: to });
  }
  return out;
}

/** One person's cost in one budget year, in whole dollars. The Excel workbook uses the same formula. */
export function personYearCost(p, year, increase) {
  const k = year.index + 1;
  const from = Math.max(1, Math.round(num(p.fromYear) || 1));
  const to = Math.round(num(p.toYear) || 999);
  if (k < from || k > to) return 0;
  const ben = p.benefits ? num(p.benefitsRate) : 0;
  return Math.round(num(p.monthly) * 12 * year.fraction * (1 + ben) * (num(p.pct) / 100) * Math.pow(1 + num(increase), k - 1));
}

/** All the numbers for an application. data is needed for the lab's general category list. */
export function calcBudget(app, program, data) {
  const years = yearsOf(app);
  const lines = programLines(program, data);
  const inc = num(app.increase) / 100;
  const zero = function () { return years.map(function () { return 0; }); };
  const sum = function (a) { return a.reduce(function (s, v) { return s + v; }, 0); };
  const people = (app.people || []).map(function (p) {
    const byYear = years.map(function (y) { return personYearCost(p, y, inc); });
    const line = lines.person.indexOf(p.line) >= 0 ? p.line : guessPersonLine(p.role, lines.person);
    return Object.assign({}, p, { line: line, byYear: byYear, total: sum(byYear) });
  });
  const costs = (app.costs || []).map(function (c) {
    const byYear = years.map(function (y) { return Math.round(num((c.amounts || [])[y.index])); });
    return Object.assign({}, c, { category: c.category || lines.cost[0] || "Other", byYear: byYear, total: sum(byYear) });
  });
  const personnel = zero(), other = zero();
  const byLine = {}, byCat = {};
  lines.person.forEach(function (l) { byLine[l] = zero(); });
  people.forEach(function (p) { p.byYear.forEach(function (v, i) { personnel[i] += v; byLine[p.line][i] += v; }); });
  costs.forEach(function (c) {
    if (!byCat[c.category]) byCat[c.category] = zero();
    c.byYear.forEach(function (v, i) { byCat[c.category][i] += v; other[i] += v; });
  });
  // Cost lines to show: the program's own lines always (the sponsor form has them), otherwise only those in use.
  const used = Object.keys(byCat);
  const offList = used.filter(function (c) { return lines.cost.indexOf(c) < 0; }).sort();
  const catOrder = (lines.ownCost ? lines.cost.slice() : lines.cost.filter(function (c) { return byCat[c]; })).concat(offList);
  catOrder.forEach(function (c) { if (!byCat[c]) byCat[c] = zero(); });
  const rate = program && program.idcMode === "separate" ? num(program.idcRate) : 0;
  const direct = years.map(function (y, i) { return personnel[i] + other[i]; });
  const indirect = direct.map(function (d) { return Math.round(d * rate); });
  const total = direct.map(function (d, i) { return d + indirect[i]; });
  // The sponsor's form, line by line: whole-term totals, rounded when the program asks for it.
  const r = lines.roundTo > 0 ? function (v) { return Math.round(v / lines.roundTo) * lines.roundTo; } : function (v) { return v; };
  const rows = lines.person.map(function (l) { return { kind: "person", name: l, byYear: byLine[l], total: sum(byLine[l]), form: r(sum(byLine[l])) }; })
    .concat(catOrder.map(function (c) { return { kind: "cost", name: c, byYear: byCat[c], total: sum(byCat[c]), form: r(sum(byCat[c])), offList: offList.indexOf(c) >= 0 }; }));
  const formDirect = rows.reduce(function (s, x) { return s + x.form; }, 0);
  const formIndirect = r(sum(indirect));
  return {
    years: years, people: people, costs: costs, rate: rate, lines: lines, rows: rows, offList: offList,
    personnel: personnel, byLine: byLine, byCat: byCat, cats: catOrder, other: other,
    direct: direct, indirect: indirect, total: total,
    sums: { personnel: sum(personnel), other: sum(other), direct: sum(direct), indirect: sum(indirect), total: sum(total) },
    form: { roundTo: lines.roundTo, direct: formDirect, indirect: formIndirect, total: formDirect + formIndirect },
  };
}

function dollars(n) { return "$" + Math.round(n).toLocaleString("en-CA"); }
function listText(a) { return a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }

/** Share of a person already committed on real grants on a given day (0 to 1 and beyond). */
function committedOn(person, day) {
  let f = 0;
  (person.allocations || []).forEach(function (a) {
    if (!a) return;
    if (a.from && day < a.from) return;
    if (a.to && day > a.to) return;
    f += num(a.fraction);
  });
  return f;
}

/**
 * Compare an application with its program's rules and with the lab's other commitments.
 * Returns a list of { level: "bad" | "warn" | "info", text }.
 */
export function checkBudget(app, program, calc, data, today) {
  const out = [];
  const add = function (level, text) { out.push({ level: level, text: text }); };
  if (!program) { add("warn", "No funding program is chosen, so no rules are applied."); }
  else {
    if (programStale(program, today)) add("warn", "The " + program.name + " card " + (program.checkedOn ? "was last checked on " + program.checkedOn : "has never been checked") + ". Check the sponsor's current guide before relying on it.");
    const months = Math.round(num(app.months));
    if (num(program.maxMonths) && months > num(program.maxMonths)) add("bad", "Length is " + months + " months. The program allows up to " + num(program.maxMonths) + ".");
    if (num(program.maxTotal) && calc.sums.total > num(program.maxTotal)) add("bad", "Total is " + dollars(calc.sums.total) + ". The program maximum is " + dollars(num(program.maxTotal)) + " (over by " + dollars(calc.sums.total - num(program.maxTotal)) + ").");
    if (num(program.maxDirectPerYear)) {
      calc.years.forEach(function (y, i) {
        const cap = num(program.maxDirectPerYear) * y.fraction;
        if (calc.direct[i] > cap + 0.5) add("bad", y.label + " direct costs are " + dollars(calc.direct[i]) + ". The program allows " + dollars(cap) + (y.fraction < 1 ? " for a " + y.months + " month year" : " per year") + ".");
      });
    }
    if (calc.offList.length && calc.lines.ownCost) add("bad", listText(calc.offList) + (calc.offList.length === 1 ? " is not a budget line" : " are not budget lines") + " on the " + program.name + " card. Move " + (calc.offList.length === 1 ? "it" : "them") + " to one of: " + calc.lines.cost.join(", ") + ".");
    if (calc.form.roundTo) add("info", "The sponsor's form takes each line as a total for the whole term, rounded to " + dollars(calc.form.roundTo) + ". Those figures are in the Sponsor form column: " + dollars(calc.form.total) + " in all.");
    const bad = (program.ineligibleCats || []);
    calc.cats.forEach(function (c) {
      if (bad.indexOf(c) >= 0) add("bad", c + " is marked not eligible on the " + program.name + " card, and this budget has " + dollars(calc.byCat[c].reduce(function (s, v) { return s + v; }, 0)) + " in it.");
    });
    if (program.idcMode === "separate") add("info", "Indirect costs are added at " + (Math.round(calc.rate * 10000) / 100) + "% of direct costs, as set on the program card.");
    else add("info", "No indirect costs are added for this program.");
  }
  if (!calc.people.length && !calc.costs.length) add("info", "Add people or costs to build the budget.");

  // Is anyone promised more than 100% across real grants and planned applications?
  const peopleById = {};
  (data.people || []).forEach(function (p) { if (p) peopleById[p.id] = p; });
  const others = (data.applications || []).filter(function (a) { return a && a.id !== app.id && a.status !== "declined" && a.status !== "awarded"; });
  const yrs = calc.years;
  (app.people || []).forEach(function (p) {
    if (!p.personId || !peopleById[p.personId]) return;
    const person = peopleById[p.personId];
    let worst = null;
    yrs.forEach(function (y) {
      const k = y.index + 1;
      if (!y.from || k < (num(p.fromYear) || 1) || k > (num(p.toYear) || 999)) return;
      const day = y.from + "-15";
      if (person.endDate && day > person.endDate) return;
      let share = committedOn(person, day) + num(p.pct) / 100;
      others.forEach(function (o) {
        yearsOf(o).forEach(function (oy) {
          if (!oy.from || y.from < oy.from || y.from > oy.to) return;
          (o.people || []).forEach(function (op) {
            const ok = oy.index + 1;
            if (op.personId === p.personId && ok >= (num(op.fromYear) || 1) && ok <= (num(op.toYear) || 999)) share += num(op.pct) / 100;
          });
        });
      });
      if (share > 1.0001 && (!worst || share > worst.share)) worst = { share: share, label: y.label, from: y.from };
    });
    if (worst) add("warn", person.name + " would be at " + Math.round(worst.share * 100) + "% in " + worst.label + " (from " + worst.from + "), counting current grants and other planned applications. That is fine if this grant replaces an existing one.");
  });
  return out;
}

/** A new, empty application. */
export function blankApplication(makeId, today) {
  const d = (today || new Date().toISOString().slice(0, 10));
  const y = +d.slice(0, 4) + 1;
  return { id: makeId(), title: "", programId: "", status: "draft", start: y + "-04", months: 36, deadline: "", increase: 3, people: [], costs: [], certIds: [], notes: "", createdAt: d };
}
