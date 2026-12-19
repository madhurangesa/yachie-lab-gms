/**
 * Lab GMS — what one person was paid between two months
 * lib/paid.js
 *
 * Pure functions. "Planned" comes from the same monthly calculation the
 * forecast uses (passed in as plannedFn). "Actual" comes from the salary
 * lines kept by the Workday import, per grant, month and employee name.
 */

function norm(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^(dr|prof|mr|ms|mrs)\.?\s+/, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
function tokens(s) { return norm(s).split(" ").filter(Boolean); }

/** Every employee name seen on imported Workday salary lines. */
export function workdayNames(data) {
  const by = (data && data.wdPayrollBy) || {};
  const seen = {};
  Object.keys(by).forEach(function (k) { Object.keys(by[k] || {}).forEach(function (n) { seen[n] = true; }); });
  return Object.keys(seen).sort();
}

/**
 * The Workday names that belong to one person in People.
 * A name linked by hand (person.wdName) wins. Otherwise: the same name, or
 * every word of the shorter name appearing in the longer one ("Jun" and "Jun Wang",
 * "Wang, Jun" and "Jun Wang"), as long as no other person in People fits as well.
 */
export function namesFor(person, people, names) {
  if (person && person.wdName) return names.filter(function (n) { return n === person.wdName; });
  const fits = function (p, n) {
    const a = tokens(p.name), b = tokens(n);
    if (!a.length || !b.length) return false;
    const small = a.length <= b.length ? a : b, big = a.length <= b.length ? b : a;
    return small.every(function (t) { return big.indexOf(t) >= 0; });
  };
  const exact = function (p, n) { return tokens(p.name).slice().sort().join(" ") === tokens(n).slice().sort().join(" "); };
  const taken = {};
  (people || []).forEach(function (p) { if (p && p.wdName) taken[p.wdName] = true; });
  return names.filter(function (n) {
    if (taken[n] || !fits(person, n)) return false;
    if (exact(person, n)) return true;
    // a looser fit only counts when nobody else fits the same Workday name
    return !(people || []).some(function (p) { return p && p.id !== person.id && !p.wdName && fits(p, n); });
  });
}

/** Workday names that match nobody in People: someone paid from a lab grant who is not in the system. */
export function unmatchedNames(data) {
  const people = (data && data.people) || [];
  const names = workdayNames(data);
  const matched = {};
  people.forEach(function (p) { namesFor(p, people, names).forEach(function (n) { matched[n] = true; }); });
  const by = (data && data.wdPayrollBy) || {};
  return names.filter(function (n) { return !matched[n]; }).map(function (n) {
    let total = 0; const grants = {}, months = {};
    Object.keys(by).forEach(function (k) {
      const e = by[k] && by[k][n];
      if (!e) return;
      total += (e.s || 0) + (e.b || 0);
      const parts = k.split("|"); grants[parts[0]] = true; months[parts[1]] = true;
    });
    const ms = Object.keys(months).sort();
    return { name: n, total: Math.round(total * 100) / 100, grantIds: Object.keys(grants), from: ms[0], to: ms[ms.length - 1] };
  });
}

/** "2026-04" plus n months. */
export function addYm(ym, n) {
  const y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n;
  const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
  return yy + "-" + (mm < 9 ? "0" : "") + (mm + 1);
}
export function monthsBetween(from, to) {
  const out = [];
  if (!/^\d{4}-\d{2}$/.test(from || "") || !/^\d{4}-\d{2}$/.test(to || "") || from > to) return out;
  for (let ym = from; ym <= to && out.length < 240; ym = addYm(ym, 1)) out.push(ym);
  return out;
}

/**
 * One person between two months.
 * plannedFn(person, grantId, ym) -> { salary, benefits, tuition } for that grant and month.
 * Returns { rows: [one per grant], totals, months, names }.
 *   row: { grantId, code, planned, plannedTuition, actual, actualSalary, actualBenefits,
 *          diff (actual minus planned, over imported months only), monthsImported, monthsMissing,
 *          byMonth: [{ ym, planned, tuition, actual, imported }] }
 */
export function paidBetween(person, data, from, to, plannedFn) {
  const months = monthsBetween(from, to);
  const grants = (data && data.grants) || [];
  const by = (data && data.wdPayrollBy) || {};
  const totalsOnly = (data && data.wdPayroll) || {};
  const names = namesFor(person, (data && data.people) || [], workdayNames(data));
  const rows = [];
  grants.forEach(function (g) {
    if (!g) return;
    const byMonth = months.map(function (ym) {
      const p = plannedFn(person, g.id, ym) || {};
      const key = g.id + "|" + ym;
      const rec = by[key];
      let s = 0, b = 0;
      if (rec) names.forEach(function (n) { if (rec[n]) { s += rec[n].s || 0; b += rec[n].b || 0; } });
      return {
        ym: ym, planned: (p.salary || 0) + (p.benefits || 0), tuition: p.tuition || 0,
        actual: s + b, actualSalary: s, actualBenefits: b,
        imported: !!rec, totalOnly: !rec && totalsOnly[key] !== undefined,
      };
    });
    const sum = function (f) { return byMonth.reduce(function (t, m) { return t + f(m); }, 0); };
    const planned = sum(function (m) { return m.planned; });
    const actual = sum(function (m) { return m.actual; });
    const tuition = sum(function (m) { return m.tuition; });
    if (Math.abs(planned) < 0.005 && Math.abs(actual) < 0.005 && Math.abs(tuition) < 0.005) return;
    const imp = byMonth.filter(function (m) { return m.imported; });
    rows.push({
      grantId: g.id, code: g.code || g.name || g.id,
      planned: planned, plannedTuition: tuition,
      actual: actual, actualSalary: sum(function (m) { return m.actualSalary; }), actualBenefits: sum(function (m) { return m.actualBenefits; }),
      plannedImported: imp.reduce(function (t, m) { return t + m.planned; }, 0),
      diff: imp.reduce(function (t, m) { return t + m.actual - m.planned; }, 0),
      monthsImported: imp.length, monthsMissing: byMonth.length - imp.length,
      monthsTotalOnly: byMonth.filter(function (m) { return m.totalOnly; }).length,
      byMonth: byMonth,
    });
  });
  const tot = function (k) { return rows.reduce(function (t, r) { return t + (r[k] || 0); }, 0); };
  return {
    months: months, names: names, rows: rows,
    totals: { planned: tot("planned"), plannedTuition: tot("plannedTuition"), actual: tot("actual"), actualSalary: tot("actualSalary"), actualBenefits: tot("actualBenefits"), diff: tot("diff"), plannedImported: tot("plannedImported") },
    anyImported: rows.some(function (r) { return r.monthsImported > 0; }),
    allImported: rows.length > 0 && rows.every(function (r) { return r.monthsMissing === 0; }),
  };
}
