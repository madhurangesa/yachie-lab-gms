/**
 * Lab GMS — "Paid between" panel on the People tab
 * components/PaidBetween.jsx
 *
 * For one person and a range of months: what the plan says each grant paid
 * them, next to what Workday actually charged, for working out cost transfers.
 * Planned figures come from the forecast's own calculation. Actual figures
 * come from Workday imports and exist only for the grant-months imported.
 */
import { useMemo, useState } from "react";
import { money, localToday, TH, TH_R, TD, TD_R, CARD_TITLE, Help } from "./ui";
import { paidBetween, workdayNames, unmatchedNames, addYm } from "../lib/paid";

const inp = "border border-gray-300 rounded-md px-2 py-1 text-sm bg-white";
const lab = "text-xs text-gray-600";

function ymLabel(ym) {
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return names[+ym.slice(5, 7) - 1] + " " + ym.slice(0, 4);
}
/** The April that starts the fiscal year containing a month. */
function fiscalStart(ym) { const y = +ym.slice(0, 4), m = +ym.slice(5, 7); return (m >= 4 ? y : y - 1) + "-04"; }

export default function PaidBetween({ person, data, setData, plannedFn, onClose }) {
  const thisMonth = localToday().slice(0, 7);
  const lastMonth = addYm(thisMonth, -1);
  const [from, setFrom] = useState(fiscalStart(lastMonth));
  const [to, setTo] = useState(lastMonth);
  const [openGrant, setOpenGrant] = useState(null);
  const res = useMemo(function () { return paidBetween(person, data, from, to, plannedFn); }, [person, data, from, to, plannedFn]);
  const allNames = useMemo(function () { return workdayNames(data); }, [data]);
  const strangers = useMemo(function () { return unmatchedNames(data); }, [data]);
  const grantCode = function (id) { const g = (data.grants || []).find(function (x) { return x.id === id; }); return g ? (g.code || g.name) : id; };
  const badRange = !res.months.length;
  const hasTuition = Math.abs(res.totals.plannedTuition) >= 0.5;
  // The name matching is tucked away unless there is something to fix: this person has no match, or a Workday name belongs to nobody.
  const [showNames, setShowNames] = useState(null);
  const nameProblem = allNames.length > 0 && (res.names.length === 0 || strangers.length > 0);
  const namesOpen = showNames === null ? nameProblem : showNames;

  function linkName(name) {
    setData(function (prev) {
      const next = Object.assign({}, prev);
      next.people = (prev.people || []).map(function (p) {
        if (p.id !== person.id) return p;
        const q = Object.assign({}, p);
        if (name) q.wdName = name; else delete q.wdName;
        return q;
      });
      return next;
    });
  }
  const diffClass = function (d) { return Math.abs(d) >= 1 ? (d > 0 ? "text-red-600" : "text-amber-700") : "text-gray-500"; };
  const diffText = function (d) { return Math.abs(d) < 1 ? "none" : (d > 0 ? "+" : "-") + money(Math.abs(d)); };

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-1">
        <div className={CARD_TITLE}>Paid between: {person.name}</div>
        <button onClick={onClose} className="font-medium rounded-md px-3 py-1 text-xs bg-gray-100 text-gray-700 hover:bg-gray-200">Close</button>
      </div>
      <Help>Planned is what this system expects from the person's rate, salary history and grant split. Actual is what Workday charged, from the ledgers you have imported. Difference is actual minus planned, counted only over months that have a Workday import, so a missing import never looks like an underpayment: a plus means Workday charged that grant more than planned, and that is the amount a cost transfer would move. Tuition is shown separately and left out of the difference. Click a grant to see it month by month.</Help>

      <div className="flex items-end gap-3 flex-wrap mb-3">
        <label className={lab}>From<br /><input type="month" className={inp} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className={lab}>To<br /><input type="month" className={inp} value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <div className="flex gap-1 flex-wrap">
          <button onClick={() => { setFrom(fiscalStart(lastMonth)); setTo(lastMonth); }} className="rounded-md px-2 py-1 text-xs bg-gray-100 text-gray-700 hover:bg-gray-200">This fiscal year</button>
        </div>
      </div>

      {badRange ? <div className="text-sm text-red-600">Choose a From month that is not after the To month.</div> : res.rows.length === 0 ? (
        <div className="text-sm text-gray-500">Nothing planned and nothing imported for {person.name} in these months.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className={TH}>Grant</th>
                <th className={TH_R}>Planned</th>
                {hasTuition && <th className={TH_R}>Planned tuition</th>}
                <th className={TH_R}>Actual</th>
                <th className={TH_R}>Difference</th>
              </tr>
            </thead>
            <tbody>
              {res.rows.map(function (r) {
                const open = openGrant === r.grantId;
                const none = r.monthsImported === 0;
                return [
                  <tr key={r.grantId}>
                    <td className={TD}><button className="text-blue-700 font-medium hover:underline" title="Show month by month" onClick={() => setOpenGrant(open ? null : r.grantId)}>{open ? "▾ " : "▸ "}{r.code}</button></td>
                    <td className={TD_R}>{money(r.planned)}</td>
                    {hasTuition && <td className={TD_R}>{money(r.plannedTuition)}</td>}
                    <td className={TD_R}>
                      {none ? <span className="text-gray-500">not imported</span> : money(r.actual)}
                      {!none && r.monthsMissing > 0 && <div className="text-xs text-gray-500 font-normal">{r.monthsImported} of {r.byMonth.length} months</div>}
                      {r.monthsTotalOnly > 0 && <div className="text-xs text-amber-700 font-normal">import {r.monthsTotalOnly === 1 ? "1 month" : r.monthsTotalOnly + " months"} again</div>}
                    </td>
                    <td className={TD_R + " " + (none ? "" : diffClass(r.diff))}>{none ? "" : diffText(r.diff)}</td>
                  </tr>,
                  open && (
                    <tr key={r.grantId + "-m"}>
                      <td colSpan={hasTuition ? 5 : 4} className="pb-3 pl-6 pr-3 bg-gray-50">
                        <table className="w-full">
                          <thead><tr><th className={TH}>Month</th><th className={TH_R}>Planned</th><th className={TH_R}>Actual salary</th><th className={TH_R}>Actual benefits</th><th className={TH_R}>Actual total</th><th className={TH_R}>Difference</th></tr></thead>
                          <tbody>
                            {r.byMonth.map(function (m) {
                              const d = m.actual - m.planned;
                              return (
                                <tr key={m.ym}>
                                  <td className={TD}>{ymLabel(m.ym)}</td>
                                  <td className={TD_R}>{money(m.planned)}</td>
                                  {m.imported ? [
                                    <td key="s" className={TD_R}>{money(m.actualSalary)}</td>,
                                    <td key="b" className={TD_R}>{money(m.actualBenefits)}</td>,
                                    <td key="t" className={TD_R}>{money(m.actual)}</td>,
                                    <td key="d" className={TD_R + " " + diffClass(d)}>{diffText(d)}</td>,
                                  ] : <td colSpan={4} className={TD_R + " text-gray-400"}>{m.totalOnly ? "imported before names were kept: import this month again" : "not imported"}</td>}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  ),
                ];
              })}
              <tr>
                <td className={TD + " font-semibold"}>Total</td>
                <td className={TD_R + " font-semibold"}>{money(res.totals.planned)}</td>
                {hasTuition && <td className={TD_R + " font-semibold"}>{money(res.totals.plannedTuition)}</td>}
                <td className={TD_R + " font-semibold"}>{res.anyImported ? money(res.totals.actual) : <span className="text-gray-500 font-normal">not imported</span>}</td>
                <td className={TD_R + " font-semibold " + (res.anyImported ? diffClass(res.totals.diff) : "")}>{res.anyImported ? diffText(res.totals.diff) : ""}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {!badRange && res.anyImported && !res.allImported && <div className="text-xs text-amber-700 mt-2">Some months in this range have no Workday import yet, so the actual total is not the full amount paid.</div>}

      {allNames.length > 0 && (
        <div className="mt-3">
          <button type="button" onClick={() => setShowNames(!showNames)} aria-expanded={namesOpen} className={"text-xs hover:underline " + (nameProblem ? "text-amber-700 font-medium" : "text-blue-700")}>
            {namesOpen ? "Hide Workday names" : nameProblem ? "Workday names need a look" : "Workday names"}
          </button>
        </div>
      )}
      {namesOpen && (
      <div className="mt-2 pt-3 border-t border-gray-100 grid gap-3 md:grid-cols-2">
        <div>
          <div className="text-sm font-medium text-gray-800">Name in Workday</div>
          {allNames.length === 0 ? <div className="text-xs text-gray-500">No Workday ledger with salary lines has been imported yet. Actuals appear after the next Workday import.</div> : (
            <div>
              <div className="text-xs text-gray-500 mb-1">{res.names.length ? "Matched to: " + res.names.join(", ") + "." : "No Workday name matches " + person.name + " on its own. Pick it here if it is in the list."}</div>
              <select aria-label="Name in Workday" className={inp} value={person.wdName || ""} onChange={(e) => linkName(e.target.value)}>
                <option value="">Match by name automatically</option>
                {allNames.map(function (n) { return <option key={n} value={n}>{n}</option>; })}
              </select>
            </div>
          )}
        </div>
        {strangers.length > 0 && (
          <div>
            <div className="text-sm font-medium text-gray-800">Paid in Workday, not matched to anyone in People</div>
            <Help>Either the name is spelled differently (link it on that person's panel) or someone is being paid from a lab grant who is not in the system.</Help>
            {strangers.map(function (s) {
              return <div key={s.name} className="text-sm text-amber-800">{s.name}: {money(s.total)} on {s.grantIds.map(grantCode).join(", ")}, {s.from === s.to ? ymLabel(s.from) : ymLabel(s.from) + " to " + ymLabel(s.to)}</div>;
            })}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
