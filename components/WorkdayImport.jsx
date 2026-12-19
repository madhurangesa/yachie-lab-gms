/**
 * Lab GMS — Workday import tab
 * components/WorkdayImport.jsx
 *
 * Upload a Workday Excel export. Nothing is written until you press Apply.
 *  - Expense detail file: tags each Workday spend category to a Research
 *    category and writes one Research line per grant, month and category.
 *  - Grants Ledger Summary file: compares Workday with the system, month by month.
 */
import React, { useState, useMemo } from "react";
import { readXlsx } from "../lib/xlsx-lite";
import {
  SKIP, detectKind, parseDetail, parseSummary, buildPlan, existingForMonth,
  rowsForBlocks, suggestCategory, matchGrant,
} from "../lib/workday";
import { money, TH, TH_R, TD, TD_R, CARD_TITLE, Help, dateTime } from "./ui";

const ymLabel = function (ym) {
  const d = new Date(ym + "-01T00:00:00Z");
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", timeZone: "UTC" });
};
const th = TH, td = TD, tdR = TD_R;

function Box({ children, tone }) {
  const tones = {
    info: "bg-blue-50 border-blue-200 text-blue-800",
    warn: "bg-amber-50 border-amber-200 text-amber-800",
    bad: "bg-red-50 border-red-200 text-red-700",
    good: "bg-green-50 border-green-200 text-green-800",
  };
  return <div className={"border rounded-lg p-3 text-xs " + (tones[tone] || tones.info)}>{children}</div>;
}

export default function WorkdayImport({ data, setData, cats, systemMonth, onBackup, makeId, userName }) {
  const grants = Array.isArray(data.grants) ? data.grants : [];
  const research = Array.isArray(data.research) ? data.research : [];
  const savedMap = (data.wdMap && typeof data.wdMap === "object") ? data.wdMap : {};
  const log = Array.isArray(data.wdImports) ? data.wdImports : [];

  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(null);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [detail, setDetail] = useState(null);     // parsed expense detail
  const [summary, setSummary] = useState(null);   // parsed ledger summary
  const [draftMap, setDraftMap] = useState({});   // tags chosen on this screen, not saved yet
  const [picked, setPicked] = useState({});       // block id -> true/false
  const [done, setDone] = useState(null);

  // Every category the user can tag to: the built-in list plus any custom ones already in use.
  const allCats = useMemo(function () {
    const seen = {};
    const out = [];
    (cats || []).concat(research.map(function (r) { return r && r.category; })).forEach(function (c) {
      if (c && !seen[c]) { seen[c] = true; out.push(c); }
    });
    return out;
  }, [cats, research]);

  const map = useMemo(function () { return Object.assign({}, savedMap, draftMap); }, [savedMap, draftMap]);
  const plan = useMemo(function () {
    return detail ? buildPlan(detail.lines, grants, map) : null;
  }, [detail, grants, map]);

  function reset() {
    setDetail(null); setSummary(null); setError(""); setFileName(""); setDraftMap({}); setPicked({}); setDone(null);
  }

  function handleFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    loadFile(file);
  }

  // Dropping a file on the box does the same as choosing it.
  function handleDrop(e) {
    e.preventDefault();
    setDragging(false);
    if (busy) return;
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    loadFile(file);
  }

  async function loadFile(file) {
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) {
      reset();
      setFileName(file.name);
      setError("That is not an Excel (.xlsx) file. In Workday, use Export to Excel and upload the file it downloads.");
      return;
    }
    reset();
    setBusy(true);
    setFileName(file.name);
    try {
      const rows = readXlsx(await file.arrayBuffer());
      const kind = detectKind(rows);
      if (kind === "detail") {
        const parsed = parseDetail(rows);
        if (parsed.error) { setError(parsed.error); }
        else {
          // Pre-fill a suggested tag for any Workday category not tagged before.
          const first = buildPlan(parsed.lines, grants, savedMap);
          const draft = {};
          first.keys.forEach(function (k) {
            if (!savedMap[k.key]) { const s = suggestCategory(k.key, allCats); if (s) draft[k.key] = s; }
          });
          // Tick every month by default, except months that already hold hand-entered lines.
          const withDraft = buildPlan(parsed.lines, grants, Object.assign({}, savedMap, draft));
          const pick = {};
          withDraft.blocks.forEach(function (b) {
            pick[b.id] = existingForMonth(research, b.grantId, b.ym).manual === 0;
          });
          setDraftMap(draft); setPicked(pick); setDetail(parsed);
        }
      } else if (kind === "summary") {
        const parsed = parseSummary(rows);
        if (parsed.error) setError(parsed.error); else setSummary(parsed);
      } else {
        setError("This file is not a Workday expense detail export or a Grants Ledger Summary export.");
      }
    } catch (err) {
      setError("Could not read this Excel file: " + (err && err.message ? err.message : "unknown error"));
    }
    setBusy(false);
  }

  function handleTag(key, value) {
    setDraftMap(function (prev) { const n = Object.assign({}, prev); n[key] = value; return n; });
  }
  function handlePick(id, value) {
    setPicked(function (prev) { const n = Object.assign({}, prev); n[id] = value; return n; });
  }

  const untaggedKeys = plan ? plan.keys.filter(function (k) { return !map[k.key]; }) : [];
  const chosen = plan ? plan.blocks.filter(function (b) { return picked[b.id]; }) : [];
  const newRows = plan ? rowsForBlocks(chosen, fileName, function () { return "preview"; }) : [];
  const newTotal = newRows.reduce(function (s, r) { return s + (+r.monthlyBase || 0); }, 0);

  function handleApply(sure) {
    if (!plan || untaggedKeys.length || !chosen.length) return;
    const msg = "Write " + newRows.length + " Research line" + (newRows.length === 1 ? "" : "s") + " totalling " + money(newTotal) +
      " for " + chosen.length + " grant-month" + (chosen.length === 1 ? "" : "s") + "? A JSON backup downloads first. Earlier Workday imports for the same months are replaced. Lines you entered by hand are not touched.";
    if (sure !== true) { setAsk(msg); return; }
    setAsk(null);
    try { if (onBackup) onBackup(); } catch (e) {}
    const rows = rowsForBlocks(chosen, fileName, makeId);
    const months = {};
    chosen.forEach(function (b) { months[b.grantId + "|" + b.ym] = true; });
    const entry = {
      at: new Date().toISOString(), by: userName || "", file: fileName,
      grantMonths: chosen.length, lines: rows.length, total: Math.round(newTotal * 100) / 100,
    };
    const finalMap = Object.assign({}, savedMap, draftMap);
    setData(function (prev) {
      const next = Object.assign({}, prev);
      const kept = (Array.isArray(prev.research) ? prev.research : []).filter(function (r) {
        return !(r && r.source === "workday" && months[r.grantId + "|" + r.wdMonth]);
      });
      next.research = kept.concat(rows);
      next.wdMap = finalMap;
      // Keep the Workday salary total for each imported grant and month, for the quarterly report's check.
      const pay = Object.assign({}, (prev.wdPayroll && typeof prev.wdPayroll === "object") ? prev.wdPayroll : {});
      chosen.forEach(function (b) { pay[b.grantId + "|" + b.ym] = Math.round((b.payroll || 0) * 100) / 100; });
      next.wdPayroll = pay;
      // And per employee, for the "Paid between" panel on the People tab.
      const payBy = Object.assign({}, (prev.wdPayrollBy && typeof prev.wdPayrollBy === "object") ? prev.wdPayrollBy : {});
      chosen.forEach(function (b) {
        const m = {};
        Object.keys(b.payBy || {}).forEach(function (n) { m[n] = { s: Math.round(b.payBy[n].s * 100) / 100, b: Math.round(b.payBy[n].b * 100) / 100 }; });
        payBy[b.grantId + "|" + b.ym] = m;
      });
      next.wdPayrollBy = payBy;
      next.wdImports = (Array.isArray(prev.wdImports) ? prev.wdImports : []).concat([entry]).slice(-50);
      return next;
    });
    setDone(entry);
    setDetail(null); setDraftMap({}); setPicked({});
  }

  function handleSaveTags() {
    const finalMap = Object.assign({}, savedMap, draftMap);
    setData(function (prev) { const next = Object.assign({}, prev); next.wdMap = finalMap; return next; });
    setDraftMap({});
  }
  function handleSavedTag(key, value) {
    setData(function (prev) {
      const next = Object.assign({}, prev);
      const m = Object.assign({}, prev.wdMap || {});
      if (value) m[key] = value; else delete m[key];
      next.wdMap = m;
      return next;
    });
  }

  function TagSelect({ value, onChange, name }) {
    return (
      <select aria-label={"Research tag for " + (name || "this category")} value={value || ""} onChange={onChange}
        className={"border rounded-md px-2 py-1 text-sm bg-white " + (value ? "border-gray-300" : "border-red-400 bg-red-50")}>
        <option value="">Choose a tag...</option>
        {allCats.map(function (c) { return <option key={c} value={c}>{c}</option>; })}
        <option value={SKIP}>Skip (do not import)</option>
      </select>
    );
  }

  // ── Summary comparison ─────────────────────────────────────────────────────
  let summaryView = null;
  if (summary) {
    const g = matchGrant(grants, summary.grantCode);
    const rowsOut = summary.months.map(function (ym) {
      let wdPay = 0, wdOther = 0, wdIdc = 0;
      summary.accounts.forEach(function (a) {
        if (!a.isExpense) return;
        const v = a.byMonth[ym] || 0;
        if (a.kind === "payroll") wdPay += v; else if (a.kind === "idc") wdIdc += v; else wdOther += v;
      });
      const sys = g && systemMonth ? systemMonth(g.id, ym) : null;
      return { ym: ym, wdPay: wdPay, wdOther: wdOther, wdIdc: wdIdc, sys: sys };
    });
    const flag = function (d) { return Math.abs(d) >= 1 ? "text-red-600 font-medium" : "text-green-700"; };
    summaryView = (
      <div className="bg-white border border-gray-200 rounded-lg p-4">
        <div className={CARD_TITLE + " mb-1"}>Workday versus the system: {summary.grantLabel || "unknown grant"}</div>
        {!g && <Box tone="bad">This grant is not in the system, so there is nothing to compare against. Workday code: {summary.grantCode || "none found"}.</Box>}
        <Help>Each amount is from Workday, with the system's figure for the same month under it. Salaries and benefits are compared with the People section. Everything else is compared with the Research section. A difference of a dollar or more is shown in red. Nothing is changed by this view.</Help>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b border-gray-200">
              <th className={th}>Month</th>
              <th className={th + " text-right"}>Salaries and benefits</th>
              <th className={th + " text-right"}>Difference</th>
              <th className={th + " text-right"}>Other costs</th>
              <th className={th + " text-right"}>Difference</th>
              <th className={th + " text-right"}>IDC</th>
            </tr></thead>
            <tbody>
              {rowsOut.map(function (r) {
                const dp = r.sys ? r.wdPay - r.sys.pers : 0;
                const dr = r.sys ? r.wdOther - r.sys.res : 0;
                return (
                  <tr key={r.ym} className="border-b border-gray-100">
                    <td className={td}>{ymLabel(r.ym)}</td>
                    <td className={tdR}>{money(r.wdPay)}<div className="text-xs text-gray-600 font-normal">{r.sys ? "system " + money(r.sys.pers) : "not in system"}</div></td>
                    <td className={tdR + " " + (r.sys ? flag(dp) : "")}>{r.sys ? money(dp) : ""}</td>
                    <td className={tdR}>{money(r.wdOther)}<div className="text-xs text-gray-600 font-normal">{r.sys ? "system " + money(r.sys.res) : "not in system"}</div></td>
                    <td className={tdR + " " + (r.sys ? flag(dr) : "")}>{r.sys ? money(dr) : ""}</td>
                    <td className={tdR}>{money(r.wdIdc)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const unknown = plan ? Object.keys(plan.unknownGrants) : [];
  const savedKeys = Object.keys(savedMap).sort();

  return (
    <div className="space-y-4">
      <div className="bg-white border border-gray-200 rounded-lg p-4">
        <div className={CARD_TITLE + " mb-2"}>Import from Workday</div>
        <Help>
          Upload a Workday Excel export. An <b>expense detail</b> file (click a total in the Grants Ledger Summary, then Export to Excel) fills the Research tab.
          A <b>Grants Ledger Summary</b> file gives a month by month comparison. Nothing is saved until you press Apply.
        </Help>
        <div
          onDragOver={(e) => { e.preventDefault(); if (!dragging) setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={"rounded-lg border-2 border-dashed px-4 py-6 text-center " + (dragging ? "border-blue-500 bg-blue-50" : "border-gray-300 bg-gray-50")}
        >
          <div className="text-sm text-gray-700 mb-3">{dragging ? "Drop the file to read it" : "Drag a Workday Excel file here"}</div>
          <div className="flex items-center justify-center gap-3 flex-wrap">
            <span className="text-xs text-gray-400">or</span>
            <label className="font-medium rounded-md cursor-pointer px-4 py-2 text-sm bg-blue-700 text-white hover:bg-blue-800">
              {busy ? "Reading..." : "Choose Excel file"}
              <input type="file" accept=".xlsx" onChange={handleFile} style={{ display: "none" }} disabled={busy} />
            </label>
            {fileName && <span className="text-xs text-gray-500">{fileName}</span>}
            {(detail || summary || error) && <button onClick={reset} className="text-xs text-gray-500 underline">Clear</button>}
          </div>
        </div>
        <details className="mt-3 text-xs text-gray-600">
          <summary className="cursor-pointer text-sm font-medium text-gray-700">Which Excel files to download from Workday</summary>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <div>
              <div className="font-medium text-gray-800 mb-1">1. Expense detail file (this one fills the Research tab)</div>
              <ol className="list-decimal ml-4 space-y-1">
                <li>In Workday, search for <b>Grants Ledger Summary</b> and open the report.</li>
                <li>Organization: choose the grant. Time Period: <b>Current Fiscal YTD</b>.</li>
                <li>Click OK. On the total expenses row, click the blue amount in the <b>Total</b> column.</li>
                <li>In the window that opens, click the <b>Export to Excel</b> icon above the table, then Download. If Workday offers Notify Me Later, the file arrives in your Workday notifications.</li>
                <li>The file is called <b>Details_View.xlsx</b>. Repeat for each grant.</li>
              </ol>
            </div>
            <div>
              <div className="font-medium text-gray-800 mb-1">2. Grants Ledger Summary file (optional, for checking)</div>
              <ol className="list-decimal ml-4 space-y-1">
                <li>Run the same report for the grant.</li>
                <li>Click the <b>Export to Excel</b> icon on the report itself, then Download.</li>
                <li>The file name contains <b>Grants Ledger Summary</b>.</li>
              </ol>
              <p className="mt-2">It shows Workday against the system month by month. It never changes anything.</p>
            </div>
          </div>
          <ul className="mt-3 list-disc ml-4 space-y-1">
            <li>Do this once a quarter, and export the fiscal year to date each time. Importing a month again replaces the earlier import, so late postings and corrections come through without doubling.</li>
            <li>The file name does not matter. The file type is recognised from its contents.</li>
            <li>Salary and benefit lines are never imported. They are only compared with the People section.</li>
          </ul>
        </details>
        {error && <div className="mt-3"><Box tone="bad">{error}</Box></div>}
        {done && (
          <div className="mt-3"><Box tone="good">
            Imported {done.lines} Research line{done.lines === 1 ? "" : "s"} totalling {money(done.total)} across {done.grantMonths} grant-month{done.grantMonths === 1 ? "" : "s"}. They are in the Research tab, marked "Workday import".
          </Box></div>
        )}
      </div>

      {summaryView}

      {plan && (
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className={CARD_TITLE + " mb-1"}>Step 1: tag the Workday categories</div>
          <p className="text-xs text-gray-500 mb-3">
            {detail.lines.length} ledger lines read{detail.skipped ? ", " + detail.skipped + " rows ignored (no date or amount)" : ""}. Each Workday spend category needs a Research tag or Skip. Tags marked "suggested" are a starting guess. Change any that are wrong. Your choices are remembered for next time.
          </p>
          {unknown.length > 0 && (
            <div className="mb-3"><Box tone="warn">
              Lines for grants that are not in the system are left out: {unknown.map(function (u) { return u + " (" + money(plan.unknownGrants[u]) + ")"; }).join(", ")}.
            </Box></div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr className="border-b border-gray-200">
                <th className={th}>Workday spend category</th>
                <th className={th + " text-right"}>Lines</th>
                <th className={th + " text-right"}>Total</th>
                <th className={th}>Research tag</th>
              </tr></thead>
              <tbody>
                {plan.keys.map(function (k) {
                  const isDraft = draftMap[k.key] && !savedMap[k.key];
                  return (
                    <tr key={k.key} className="border-b border-gray-100">
                      <td className={td}>{k.key}</td>
                      <td className={tdR}>{k.lines}</td>
                      <td className={tdR}>{money(k.total)}</td>
                      <td className={td}>
                        <TagSelect name={k.key} value={map[k.key]} onChange={function (e) { handleTag(k.key, e.target.value); }} />
                        {isDraft && <span className="ml-2 text-xs text-amber-600">suggested</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="text-sm font-medium text-gray-800 mt-6 mb-1">Step 2: choose the months to import</div>
          <Help>
            Salary and benefit lines are never imported. They are shown against the People section so you can see the difference. Months that already have lines you entered by hand start unticked, because importing on top would count those costs twice.
          </Help>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr className="border-b border-gray-200">
                <th className={th}></th>
                <th className={th}>Grant</th>
                <th className={th}>Month</th>
                <th className={th + " text-right"}>To import</th>
                <th className={th + " text-right"}>Already in system</th>
                <th className={th + " text-right"}>Salaries (not imported)</th>
              </tr></thead>
              <tbody>
                {plan.blocks.map(function (b) {
                  const ex = existingForMonth(research, b.grantId, b.ym);
                  const sys = systemMonth ? systemMonth(b.grantId, b.ym) : null;
                  const catList = Object.values(b.cats);
                  const nothing = catList.length === 0;
                  return (
                    <tr key={b.id} className={"border-b border-gray-100 " + (picked[b.id] ? "" : "opacity-60")}>
                      <td className={td}>
                        <input aria-label={"Import " + b.grantCode + " " + ymLabel(b.ym)} type="checkbox" checked={!!picked[b.id]} disabled={nothing}
                          onChange={function (e) { handlePick(b.id, e.target.checked); }} />
                      </td>
                      <td className={td + " font-medium"}>{b.grantCode}</td>
                      <td className={td + " whitespace-nowrap"}>{ymLabel(b.ym)}</td>
                      <td className={tdR}>{money(b.research)}
                        <div className="text-xs text-gray-600 font-normal">
                          {catList.map(function (c) { return c.category + " " + money(c.total); }).join("; ")}
                          {b.untagged !== 0 && <span className="text-red-600">{catList.length ? "; " : ""}{money(b.untagged)} not tagged yet</span>}
                          {b.skipped !== 0 && <span>{catList.length || b.untagged !== 0 ? "; " : ""}{money(b.skipped)} skipped</span>}
                        </div>
                      </td>
                      <td className={tdR}>
                        <span className={ex.manual ? "text-amber-700 font-medium" : ""}>{money(ex.manual)}</span>
                        <div className="text-xs text-gray-600 font-normal">{ex.manual ? "entered by hand" : ""}{ex.manual && ex.imported ? "; " : ""}{ex.imported ? money(ex.imported) + " from an earlier import, replaced" : ""}</div>
                      </td>
                      <td className={tdR}>{money(b.payroll)}
                        <div className={"text-xs font-normal " + (sys && Math.abs(b.payroll - sys.pers) >= 1 ? "text-red-600" : "text-gray-600")}>{sys ? "system " + money(sys.pers) : "not in system"}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center gap-3 flex-wrap">
            <button onClick={() => handleApply(false)} disabled={untaggedKeys.length > 0 || chosen.length === 0}
              className={"font-medium rounded-md px-4 py-2 text-sm text-white " + (untaggedKeys.length > 0 || chosen.length === 0 ? "bg-gray-300 cursor-not-allowed" : "bg-green-700 hover:bg-green-800 cursor-pointer")}>
              Apply: write {newRows.length} line{newRows.length === 1 ? "" : "s"}, {money(newTotal)}
            </button>
            {Object.keys(draftMap).length > 0 && <button onClick={handleSaveTags} className="text-xs text-blue-700 underline">Save tags only</button>}
            {untaggedKeys.length > 0 && <span className="text-xs text-red-600">{untaggedKeys.length} Workday categor{untaggedKeys.length === 1 ? "y still needs" : "ies still need"} a tag.</span>}
            {untaggedKeys.length === 0 && chosen.length === 0 && <span className="text-xs text-gray-500">Tick at least one month.</span>}
          </div>
          {ask && (
            <div role="alert" className="mt-3 flex items-center gap-3 flex-wrap text-sm text-gray-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              <span className="flex-1 min-w-[260px]">{ask}</span>
              <button onClick={() => handleApply(true)} className="font-medium rounded-md px-4 py-2 text-sm text-white bg-green-700 hover:bg-green-800">Yes, apply</button>
              <button onClick={() => setAsk(null)} className="font-medium rounded-md px-4 py-2 text-sm bg-gray-100 text-gray-700 hover:bg-gray-200">Cancel</button>
            </div>
          )}
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-lg p-4">
        <div className={CARD_TITLE + " mb-1"}>Saved tags</div>
        <Help>How each Workday spend category is filed. Change a tag here and it applies to the next import.</Help>
        {savedKeys.length === 0 ? (
          <div className="text-xs text-gray-400">No tags saved yet. They appear here after your first import.</div>
        ) : (
          <table className="w-full">
            <thead><tr className="border-b border-gray-200"><th className={th}>Workday spend category</th><th className={th}>Research tag</th></tr></thead>
            <tbody>
              {savedKeys.map(function (k) {
                return (
                  <tr key={k} className="border-b border-gray-100">
                    <td className={td}>{k}</td>
                    <td className={td}><TagSelect name={k} value={savedMap[k]} onChange={function (e) { handleSavedTag(k, e.target.value); }} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {log.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className={CARD_TITLE + " mb-2"}>Import history</div>
          <table className="w-full">
            <thead><tr className="border-b border-gray-200">
              <th className={th}>When</th><th className={th}>By</th><th className={th}>File</th>
              <th className={th + " text-right"}>Grant-months</th><th className={th + " text-right"}>Lines</th><th className={th + " text-right"}>Total</th>
            </tr></thead>
            <tbody>
              {log.slice().reverse().map(function (e, i) {
                return (
                  <tr key={i} className="border-b border-gray-100">
                    <td className={td + " whitespace-nowrap"}>{dateTime(e.at)}</td>
                    <td className={td}>{e.by}</td>
                    <td className={td + " text-xs"}>{e.file}</td>
                    <td className={tdR}>{e.grantMonths}</td>
                    <td className={tdR}>{e.lines}</td>
                    <td className={tdR}>{money(e.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
