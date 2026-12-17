/**
 * Lab GMS — Quarterly report page
 * components/QuarterlyReport.jsx
 *
 * A one to two page financial report for a fiscal quarter, built from the
 * data already in the system. "Save as PDF" opens the browser's print window,
 * where the report can be saved as a PDF and attached to an email.
 * The only thing this page saves is the notes box.
 */
import { useMemo, useState } from "react";
import { listQuarters, buildReport, ymLabel, ymShort } from "../lib/report";

function money(n) {
  if (n == null || isNaN(n)) return "$0";
  const v = Math.round(n);
  const s = "$" + Math.abs(v).toLocaleString("en-CA");
  return v < 0 ? "(" + s + ")" : s;
}
const th = "text-left text-[11px] font-medium text-gray-500 uppercase tracking-wide py-1.5 pr-3 border-b border-gray-300";
const thR = th + " text-right";
const td = "py-1.5 pr-3 text-xs text-gray-800 border-b border-gray-100 align-top";
const tdR = td + " text-right tabular-nums whitespace-nowrap";
const tone = { ok: "text-green-700", warn: "text-amber-700", bad: "text-red-600", ended: "text-gray-400" };

function Tile({ label, value, sub }) {
  return (
    <div className="border border-gray-200 rounded-md px-3 py-2">
      <div className="text-[11px] text-gray-500 uppercase tracking-wide">{label}</div>
      <div className="text-lg font-semibold text-gray-900 tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-gray-500">{sub}</div>}
    </div>
  );
}
function Section({ n, title, note, children }) {
  return (
    <div className="mt-5 gms-avoid-break">
      <div className="text-sm font-semibold text-gray-900">{n}. {title}</div>
      {note && <div className="text-[11px] text-gray-500 mb-1">{note}</div>}
      {children}
    </div>
  );
}

export default function QuarterlyReport({ data, setData, forecastFn, fc0, labName, userName }) {
  const today = new Date();
  const todayYm = today.getFullYear() + "-" + (today.getMonth() < 9 ? "0" : "") + (today.getMonth() + 1);
  const quarters = useMemo(function () { return listQuarters(String(fc0).slice(0, 7), todayYm); }, [fc0, todayYm]);
  const [qKey, setQKey] = useState(quarters.length ? quarters[0].key : "");
  const quarter = quarters.find(function (q) { return q.key === qKey; }) || quarters[0];

  const rep = useMemo(function () {
    if (!quarter) return null;
    return buildReport(data, fc0, quarter, forecastFn, todayYm);
  }, [data, fc0, quarter, todayYm]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!quarter || !rep) return <div className="text-sm text-gray-500">Add a grant to see the quarterly report.</div>;

  const notes = (data.reportNotes && data.reportNotes[quarter.key]) || "";
  function setNotes(v) {
    setData(function (prev) {
      const next = Object.assign({}, prev);
      next.reportNotes = Object.assign({}, prev.reportNotes || {});
      next.reportNotes[quarter.key] = v;
      return next;
    });
  }
  // Print only the report. A copy of it is placed directly under <body> and,
  // for printing only, everything else on the page is switched off. The copy
  // then lays out on a clean page with normal margins.
  function savePdf() {
    const src = document.getElementById("gms-report");
    if (!src) return;
    const clear = function () {
      const a = document.getElementById("gms-print-root"); if (a) a.remove();
      const b = document.getElementById("gms-print-style"); if (b) b.remove();
    };
    clear();
    const style = document.createElement("style");
    style.id = "gms-print-style";
    style.textContent =
      "#gms-print-root { display: none; }" +
      "@media print {" +
      // Page margins are built into the copy itself (a spacer that repeats at the top and
      // bottom of every page, plus side padding), so they hold even when the print window's
      // Margins setting is None.
      "  @page { size: letter portrait; margin: 0; }" +
      "  #gms-print-root table.gms-pf { width: 100%; border-collapse: collapse; border-spacing: 0; }" +
      "  #gms-print-root table.gms-pf > thead { display: table-header-group; }" +
      "  #gms-print-root table.gms-pf > tfoot { display: table-footer-group; }" +
      "  #gms-print-root td.gms-pf-space { height: 13mm; padding: 0; border: 0; }" +
      "  #gms-print-root td.gms-pf-body { padding: 0 14mm; border: 0; vertical-align: top; }" +
      "  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; height: auto !important; overflow: visible !important; }" +
      "  body > *:not(#gms-print-root) { display: none !important; }" +
      "  #gms-print-root { display: block !important; }" +
      // The main page has an older print rule that hides everything; the report copy must stay visible.
      "  #gms-print-root, #gms-print-root * { visibility: visible !important; }" +
      "  #gms-print-root .gms-print-copy { border: 0 !important; padding: 0 !important; margin: 0 !important; max-width: none !important; width: 100% !important; box-shadow: none !important; }" +
      "  #gms-print-root .gms-no-print { display: none !important; }" +
      "  #gms-print-root .gms-avoid-break, #gms-print-root .gms-print-copy tr { break-inside: avoid; page-break-inside: avoid; }" +
      "  #gms-print-root * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }" +
      "}";
    document.head.appendChild(style);
    const root = document.createElement("div");
    root.id = "gms-print-root";
    const copy = src.cloneNode(true);
    copy.removeAttribute("id");
    copy.classList.add("gms-print-copy");
    root.innerHTML = '<table class="gms-pf"><thead><tr><td class="gms-pf-space"></td></tr></thead>' +
      '<tfoot><tr><td class="gms-pf-space"></td></tr></tfoot><tbody><tr><td class="gms-pf-body"></td></tr></tbody></table>';
    root.querySelector("td.gms-pf-body").appendChild(copy);
    document.body.appendChild(root);
    // The page title becomes the suggested PDF file name.
    const oldTitle = document.title;
    document.title = labName + " quarterly report " + quarter.label;
    let done = false;
    const finish = function () {
      if (done) return;
      done = true;
      document.title = oldTitle;
      window.removeEventListener("afterprint", finish);
      clear();
    };
    window.addEventListener("afterprint", finish);
    setTimeout(function () { window.print(); }, 50);
    // Safety net if the browser never reports that printing ended.
    setTimeout(finish, 10 * 60 * 1000);
  }

  const live = rep.grants.filter(function (g) { return g.status !== "ended"; });
  const checked = live.filter(function (g) { return g.wdPay !== null; });
  const prepared = today.toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" });

  return (
    <div className="space-y-4">

      <div className="bg-white border border-gray-200 rounded-lg p-4 gms-no-print">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="text-sm font-medium text-gray-800">Quarterly report</div>
          <select value={quarter.key} onChange={(e) => setQKey(e.target.value)} className="border border-gray-300 rounded-md px-2 py-1.5 text-sm bg-white">
            {quarters.map(function (q) { return <option key={q.key} value={q.key}>{q.label} ({q.range})</option>; })}
          </select>
          <button onClick={savePdf} className="font-medium rounded-md px-4 py-2 text-sm bg-blue-700 text-white hover:bg-blue-800">Save as PDF</button>
          <span className="text-xs text-gray-500">In the print window, choose "Save as PDF" as the printer. Then attach the file to your email.</span>
        </div>
        <p className="text-xs text-gray-500 mt-2">
          The report uses what is in the system right now. For a finished quarter, import the Workday files first so it shows actuals instead of estimates.
        </p>
      </div>

      <div id="gms-report" className="bg-white border border-gray-200 rounded-lg p-6 max-w-4xl">
        <div className="flex items-end justify-between flex-wrap gap-2 border-b border-gray-300 pb-2">
          <div>
            <div className="text-xl font-semibold text-gray-900">{labName}: quarterly financial report</div>
            <div className="text-sm text-gray-700">{quarter.label}, {quarter.range}</div>
          </div>
          <div className="text-[11px] text-gray-500 text-right">
            Prepared {prepared}{userName ? " by " + userName : ""}
            {rep.inProgress && <div className="text-amber-700">Quarter still in progress: later months are estimates</div>}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
          <Tile label="Balance at quarter end" value={money(rep.totals.endBal)} sub={live.length + " active grant" + (live.length === 1 ? "" : "s")} />
          <Tile label="Spent this quarter" value={money(rep.totals.spend)} sub="salaries, research, indirect" />
          <Tile label="Received this quarter" value={money(rep.totals.inflow)} />
          <Tile label="Expected next 6 months" value={money(rep.expectedTotal)} sub={rep.expected.length + " instalment" + (rep.expected.length === 1 ? "" : "s")} />
        </div>

        <Section n={1} title="Balance and outlook by grant" note="Balances are at the end of the quarter. Outlook runs the current plan forward.">
          <table className="w-full">
            <thead><tr>
              <th className={th}>Grant</th><th className={th}>Ends</th>
              <th className={thR}>Opening</th><th className={thR}>Received</th><th className={thR}>Spent</th><th className={thR}>Closing</th>
              <th className={th + " pl-2"}>Outlook</th>
            </tr></thead>
            <tbody>
              {rep.grants.map(function (g) {
                return (
                  <tr key={g.id} className={g.status === "ended" ? "text-gray-400" : ""}>
                    <td className={td + " font-medium whitespace-nowrap"}>{g.code}</td>
                    <td className={td + " whitespace-nowrap"}>{g.endYm ? ymLabel(g.endYm) : "Open"}</td>
                    <td className={tdR}>{money(g.startBal)}</td>
                    <td className={tdR}>{g.inflow ? money(g.inflow) : ""}</td>
                    <td className={tdR}>{money(g.spend)}</td>
                    <td className={tdR + (g.endBal < 0 ? " text-red-600 font-medium" : " font-medium")}>{money(g.endBal)}</td>
                    <td className={td + " pl-2 " + tone[g.status]}>
                      {g.outlook}
                      {g.monthsLeft !== null && g.status !== "ended" && <span className="text-gray-500"> ({g.monthsLeft} month{g.monthsLeft === 1 ? "" : "s"} left)</span>}
                      {g.balanceAtEnd !== null && <span className="text-gray-500">, {money(g.balanceAtEnd)} left at the end</span>}
                    </td>
                  </tr>
                );
              })}
              <tr>
                <td className={td + " font-semibold"} colSpan={2}>Total, active grants</td>
                <td className={tdR + " font-semibold"}>{money(rep.totals.startBal)}</td>
                <td className={tdR + " font-semibold"}>{money(rep.totals.inflow)}</td>
                <td className={tdR + " font-semibold"}>{money(rep.totals.spend)}</td>
                <td className={tdR + " font-semibold"}>{money(rep.totals.endBal)}</td>
                <td className={td}></td>
              </tr>
            </tbody>
          </table>
        </Section>

        <Section n={2} title="Spending this quarter" note="Research shows Workday actuals for imported months and estimates for the rest.">
          <table className="w-full">
            <thead><tr>
              <th className={th}>Grant</th><th className={thR}>Salaries</th><th className={thR}>Research</th>
              <th className={thR}>Indirect</th><th className={thR}>Total</th><th className={th + " pl-2"}>Research source</th>
            </tr></thead>
            <tbody>
              {live.map(function (g) {
                const src = !g.res ? "" : g.resEstimate < 0.5 ? "Workday actuals" : g.resActual < 0.5 ? "Estimate" : "Actuals " + money(g.resActual) + ", estimate " + money(g.resEstimate);
                return (
                  <tr key={g.id}>
                    <td className={td + " font-medium whitespace-nowrap"}>{g.code}</td>
                    <td className={tdR}>{money(g.pers)}</td><td className={tdR}>{money(g.res)}</td>
                    <td className={tdR}>{money(g.idc)}</td><td className={tdR + " font-medium"}>{money(g.spend)}</td>
                    <td className={td + " pl-2 text-gray-600"}>{src}</td>
                  </tr>
                );
              })}
              <tr>
                <td className={td + " font-semibold"}>Total</td>
                <td className={tdR + " font-semibold"}>{money(rep.totals.pers)}</td><td className={tdR + " font-semibold"}>{money(rep.totals.res)}</td>
                <td className={tdR + " font-semibold"}>{money(rep.totals.idc)}</td><td className={tdR + " font-semibold"}>{money(rep.totals.spend)}</td>
                <td className={td}></td>
              </tr>
            </tbody>
          </table>
          {rep.byCat.length > 0 && (
            <div className="mt-2 text-xs text-gray-700">
              <span className="font-medium">Research by category: </span>
              {rep.byCat.map(function (c, i) { return <span key={c.category}>{i ? "; " : ""}{c.category} {money(c.amount)}</span>; })}
            </div>
          )}
        </Section>

        <Section n={3} title="Workday check" note="Salaries in Workday against the People section, for the months imported from Workday.">
          {checked.length === 0 ? (
            <div className="text-xs text-gray-600 mt-1">No Workday file has been imported for this quarter yet, so there is nothing to compare.</div>
          ) : (
            <table className="w-full">
              <thead><tr>
                <th className={th}>Grant</th><th className={th}>Months imported</th>
                <th className={thR}>Workday salaries</th><th className={thR}>System people</th><th className={thR}>Difference</th>
              </tr></thead>
              <tbody>
                {checked.map(function (g) {
                  const off = Math.abs(g.payDiff) >= 1;
                  return (
                    <tr key={g.id}>
                      <td className={td + " font-medium whitespace-nowrap"}>{g.code}</td>
                      <td className={td}>{g.actualMonths.map(ymShort).join(", ")}</td>
                      <td className={tdR}>{money(g.wdPay)}</td><td className={tdR}>{money(g.sysPayForWd)}</td>
                      <td className={tdR + (off ? " text-red-600 font-medium" : " text-green-700")}>{off ? money(g.payDiff) : "Matches"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Section>

        <Section n={4} title="Money expected in" note={"Instalments dated in the six months after " + ymLabel(quarter.end) + "."}>
          {rep.expected.length === 0 ? (
            <div className="text-xs text-gray-600 mt-1">None recorded.</div>
          ) : (
            <table className="w-full">
              <thead><tr><th className={th}>Date</th><th className={th}>Grant</th><th className={thR}>Amount</th><th className={th + " pl-2"}>Note</th></tr></thead>
              <tbody>
                {rep.expected.map(function (f, i) {
                  return (
                    <tr key={i}>
                      <td className={td + " whitespace-nowrap"}>{f.date}</td><td className={td + " font-medium whitespace-nowrap"}>{f.code}</td>
                      <td className={tdR}>{money(f.amount)}</td><td className={td + " pl-2 text-gray-600"}>{f.notes}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Section>

        <Section n={5} title="Needs attention">
          {rep.flags.length === 0 ? (
            <div className="text-xs text-gray-600 mt-1">Nothing flagged by the system.</div>
          ) : (
            <ul className="list-disc ml-4 mt-1 text-xs text-gray-800 space-y-0.5">
              {rep.flags.map(function (f, i) { return <li key={i}>{f}</li>; })}
            </ul>
          )}
          <textarea
            value={notes} onChange={(e) => setNotes(e.target.value)} rows={3}
            placeholder="Your notes for this quarter (decisions needed, context). Saved with the report."
            className="gms-no-print mt-2 w-full border border-gray-300 rounded-md px-2 py-1.5 text-xs"
          />
          {notes && <div className="hidden print:block mt-2 text-xs text-gray-800 whitespace-pre-wrap"><span className="font-medium">Notes: </span>{notes}</div>}
        </Section>
      </div>
    </div>
  );
}
