/**
 * Lab GMS — RPB import
 * components/RpbImport.jsx
 *
 * Drop a UBC Research Project Budget (RPB) PDF to add a new grant or to update
 * one that is already in the system. The PDF is read in the browser and is not
 * stored: only the facts read from it are kept on the grant.
 * Nothing is saved until Apply is pressed, and a JSON backup downloads first.
 */
import { useState } from "react";
import { parseRpb, planRpb, rpbRecord } from "../lib/rpb";
import { money, dollars, localToday, TH, TH_R, TD, TD_R, CARD_TITLE, Help } from "./ui";

const th = TH, thR = TH_R, td = TD, tdR = TD_R;
const inp = "border border-gray-300 rounded-md px-2 py-1 text-sm bg-white w-full";

function Box({ children, tone }) {
  const tones = { info: "bg-blue-50 border-blue-200 text-blue-800", warn: "bg-amber-50 border-amber-200 text-amber-800", bad: "bg-red-50 border-red-200 text-red-700", good: "bg-green-50 border-green-200 text-green-800" };
  return <div className={"border rounded-md px-3 py-2 text-sm " + (tones[tone] || tones.info)}>{children}</div>;
}
function Fact({ label, children }) {
  return <div><div className="text-[11px] text-gray-500 uppercase tracking-wide">{label}</div><div className="text-sm text-gray-800">{children || "Not stated"}</div></div>;
}

// Read the text of a PDF in the browser. Lines are kept so the reader can find the labels.
async function pdfText(file) {
  const pdfjs = await import("pdfjs-dist/build/pdf");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.js", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let out = "";
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    let lastY = null;
    tc.items.forEach(function (it) {
      const y = Math.round(it.transform[5]);
      if (lastY !== null && Math.abs(y - lastY) > 1) out += "\n";
      else if (out && !out.endsWith("\n") && !out.endsWith(" ")) out += " ";
      out += it.str;
      lastY = y;
    });
    out += "\n";
  }
  return out;
}

// Certificates as printed on the RPB. When a number is in the Certificates list in
// Settings, that list's expiry date is used, because it is kept current.
function certLines(reviews, today, list) {
  const names = { human: "Human ethics", animal: "Animal care", biosafety: "Biosafety" };
  const current = {};
  (list || []).forEach(function (c) { if (c && c.number) current[String(c.number).trim().toUpperCase()] = c; });
  const out = [];
  Object.keys(names).forEach(function (k) {
    const r = reviews && reviews[k];
    if (!r || !r.required) return;
    const hit = r.certificate ? current[String(r.certificate).trim().toUpperCase()] : null;
    const expires = hit && hit.expires ? hit.expires : r.expires;
    const expired = expires && expires < today;
    out.push({ key: k, text: names[k] + (r.certificate ? " " + r.certificate : "") + (expires ? (expired ? ", expired " : ", expires ") + expires : ", no expiry shown") + (hit && hit.expires ? " (from Settings)" : ""), expired: !!expired });
  });
  return out;
}

function RpbFacts({ r, today, list }) {
  const certs = certLines(r.reviews, today, list);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
        <Fact label="Grant">{r.grantName}</Fact>
        <Fact label="RPB">{r.date} · batch {r.batch} · {r.status}</Fact>
        <Fact label="Project period">{r.projectStart} to {r.projectEnd}</Fact>
        <Fact label="Funds can be used until">{r.spendUntil}{r.useFundsEnd && r.useFundsEnd > r.projectEnd ? " (authority to use funds)" : ""}</Fact>
        <Fact label="Sponsor">{r.sponsor}{r.sponsorRef ? " · ref " + r.sponsorRef : ""}</Fact>
        <Fact label="Indirect cost rate">{r.rateText}</Fact>
        <Fact label="Worktags">{[r.grantId, r.costCenter, r.fund, r.awardNumber].filter(Boolean).join(" · ")}</Fact>
        <Fact label="FAS number · award type">{[r.fas, r.awardType].filter(Boolean).join(" · ")}</Fact>
      </div>
      <Fact label="Title">{r.title}</Fact>
      <table className="w-full">
        <thead><tr><th className={th}>Budget year</th><th className={th}>From</th><th className={th}>To</th><th className={thR}>Initial</th><th className={thR}>Change</th><th className={thR}>Final</th></tr></thead>
        <tbody>
          {(r.budgets || []).map(function (b) {
            return <tr key={b.start}><td className={td}>{b.year} <span className="text-gray-400">({b.label})</span></td><td className={td}>{b.start}</td><td className={td}>{b.end}</td><td className={tdR}>{money(b.initial)}</td><td className={tdR}>{money(b.change)}</td><td className={tdR}>{money(b.final)}</td></tr>;
          })}
          {r.total && <tr><td className={td + " font-semibold"} colSpan={3}>Total</td><td className={tdR + " font-semibold"}>{money(r.total.initial)}</td><td className={tdR + " font-semibold"}>{money(r.total.change)}</td><td className={tdR + " font-semibold"}>{money(r.total.final)}</td></tr>}
        </tbody>
      </table>
      <div className="grid gap-3 md:grid-cols-3">
        <Fact label="Certificates on the RPB">
          {certs.length === 0 ? "None required" : certs.map(function (c) { return <div key={c.key} className={c.expired ? "text-red-600" : ""}>{c.text}</div>; })}
        </Fact>
        <Fact label="Research Services contact">{r.orsContact ? r.orsContact.name + ", " + r.orsContact.email : ""}</Fact>
        <Fact label="Research Finance contact">{r.rfContact ? r.rfContact.name + ", " + r.rfContact.email : ""}</Fact>
      </div>
      {r.comments && <Fact label="Comments on the RPB"><span className="text-xs text-gray-600">{r.comments}</span></Fact>}
    </div>
  );
}

export default function RpbImport({ data, setData, fc0, makeId, userName, onBackup, part, onClose }) {
  const grants = Array.isArray(data.grants) ? data.grants : [];
  const today = localToday();
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(null);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [rpb, setRpb] = useState(null);
  const [plan, setPlan] = useState(null);
  const [draft, setDraft] = useState(null);     // new grant boxes
  const [fieldOn, setFieldOn] = useState({});   // update: which field changes to apply
  const [flows, setFlows] = useState([]);       // money-in lines, editable
  const [done, setDone] = useState("");
  const [open, setOpen] = useState({});         // RPBs on file: which rows are expanded
  const [showList, setShowList] = useState(false);

  function reset() { setError(""); setFileName(""); setRpb(null); setPlan(null); setDraft(null); setFieldOn({}); setFlows([]); }

  async function loadFile(file) {
    if (!file) return;
    reset(); setDone("");
    setFileName(file.name);
    if (!/\.pdf$/i.test(file.name)) { setError("That is not a PDF. Upload the RPB PDF that Research Services sends for the grant."); return; }
    setBusy(true);
    try {
      const parsed = parseRpb(await pdfText(file));
      if (parsed.error) { setError(parsed.error); }
      else {
        const pl = planRpb(data, parsed, fc0);
        setRpb(parsed); setPlan(pl);
        setDraft(pl.draft ? Object.assign({}, pl.draft, { idcPct: Math.round((pl.draft.idcRate || 0) * 10000) / 100 }) : null);
        const on = {};
        pl.fields.forEach(function (f) { on[f.key] = f.on; });
        setFieldOn(on);
        setFlows(pl.inflows.map(function (f) { return Object.assign({}, f); }));
      }
    } catch (e) {
      setError("The PDF could not be read. " + (e && e.message ? e.message : ""));
    }
    setBusy(false);
  }
  function handleFile(e) { const f = e.target.files && e.target.files[0]; e.target.value = ""; loadFile(f); }
  function handleDrop(e) { e.preventDefault(); setDragging(false); if (!busy) loadFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]); }
  function setFlow(i, patch) { setFlows(function (prev) { return prev.map(function (f, j) { return j === i ? Object.assign({}, f, patch) : f; }); }); }

  const chosenFlows = flows.filter(function (f) { return f.on && f.date && Math.abs(+f.amount) >= 0.01; });
  const flowTotal = chosenFlows.reduce(function (s, f) { return s + (+f.amount || 0); }, 0);
  const codeTaken = !!(draft && grants.some(function (g) { return g && String(g.code || "").toUpperCase() === String(draft.code || "").trim().toUpperCase(); }));
  const canCreate = !!(draft && String(draft.code || "").trim() && draft.startDate && !codeTaken);

  function handleApply(sure) {
    if (!rpb || !plan) return;
    const isNew = plan.mode === "new";
    if (isNew && !canCreate) return;
    const name = isNew ? String(draft.code).trim() : plan.grant.code;
    const changes = isNew ? [] : plan.fields.filter(function (f) { return fieldOn[f.key]; });
    const msg = (isNew ? "Create grant " + name : "Update grant " + name + " (" + changes.length + " field change" + (changes.length === 1 ? "" : "s") + ")") +
      (chosenFlows.length ? " and add " + chosenFlows.length + " money-in line" + (chosenFlows.length === 1 ? "" : "s") + " totalling " + money(flowTotal) : "") +
      "? A JSON backup downloads first.";
    if (sure !== true) { setAsk(msg); return; }
    setAsk(null);
    try { if (onBackup) onBackup(); } catch (e) {}
    const record = rpbRecord(rpb, fileName, userName);
    const histLine = { date: rpb.date, batch: rpb.batch, status: rpb.status, total: rpb.total ? rpb.total.final : null, importedAt: record.importedAt, importedBy: userName || "" };
    const grantId = isNew ? makeId() : plan.grant.id;
    const newFlows = chosenFlows.map(function (f) {
      return { id: makeId(), grantId: grantId, date: f.date, amount: Math.round(+f.amount * 100) / 100, notes: "RPB " + rpb.batch + ": " + f.label, source: "rpb" };
    });
    setData(function (prev) {
      const next = Object.assign({}, prev);
      const list = Array.isArray(prev.grants) ? prev.grants.slice() : [];
      if (isNew) {
        const pctNum = parseFloat(draft.idcPct);
        const rate = isNaN(pctNum) ? 0 : pctNum / 100;
        list.push({
          id: grantId, active: true, code: String(draft.code).trim(), funder: draft.funder || "", fullName: draft.fullName || "",
          type: draft.type || "Operating", startDate: draft.startDate, endDate: draft.endDate || "",
          totalAward: +draft.totalAward || 0, idcRate: rate, idcExempt: rate === 0, notes: draft.notes || "", caps: {},
          rpb: record, rpbHistory: [histLine],
        });
      } else {
        const i = list.findIndex(function (g) { return g && g.id === grantId; });
        if (i >= 0) {
          const g = Object.assign({}, list[i]);
          changes.forEach(function (f) {
            if (f.key === "idcRate") { g.idcRate = f.next; g.idcExempt = f.next === 0; }
            else g[f.key] = f.next;
          });
          g.rpb = record;
          g.rpbHistory = (Array.isArray(g.rpbHistory) ? g.rpbHistory : []).concat([histLine]).slice(-20);
          list[i] = g;
        }
      }
      next.grants = list;
      next.inflows = (Array.isArray(prev.inflows) ? prev.inflows : []).concat(newFlows);
      return next;
    });
    setDone((isNew ? "Created grant " + name : "Updated grant " + name) + " from RPB " + rpb.batch + (newFlows.length ? ", with " + newFlows.length + " money-in line" + (newFlows.length === 1 ? "" : "s") + " totalling " + money(flowTotal) : "") + ".");
    reset();
  }

  const onFile = grants.filter(function (g) { return g && g.rpb; });

  const showImport = part !== "onfile";
  const showOnFile = part !== "import";
  if (!showImport && onFile.length === 0) return null;

  return (
    <div className={"space-y-4 " + (showImport ? "mb-4" : "mt-4")}>
      {showImport && <div className="bg-white border border-gray-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-1">
          <div className={CARD_TITLE + ""}>Import an RPB</div>
          {onClose && <button onClick={() => { reset(); setDone(""); onClose(); }} className="text-xs text-gray-500 underline">Close</button>}
        </div>
        <Help>
          Drop the Research Project Budget PDF from Research Services to add a new grant, or to update one that is already here (more money, a new end date, a new rate).
          The PDF is read on your computer and is not stored. Nothing is saved until you press Apply.
        </Help>
        <div
          onDragOver={(e) => { e.preventDefault(); if (!dragging) setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={"rounded-lg border-2 border-dashed px-4 py-5 text-center " + (dragging ? "border-blue-500 bg-blue-50" : "border-gray-300 bg-gray-50")}
        >
          <div className="text-sm text-gray-700 mb-3">{dragging ? "Drop the RPB to read it" : "Drag an RPB PDF here"}</div>
          <div className="flex items-center justify-center gap-3 flex-wrap">
            <span className="text-xs text-gray-400">or</span>
            <label className="font-medium rounded-md cursor-pointer px-4 py-2 text-sm bg-blue-700 text-white hover:bg-blue-800">
              {busy ? "Reading..." : "Choose RPB PDF"}
              <input type="file" accept=".pdf,application/pdf" onChange={handleFile} style={{ display: "none" }} disabled={busy} />
            </label>
            {fileName && <span className="text-xs text-gray-500">{fileName}</span>}
            {(rpb || error) && <button onClick={reset} className="text-xs text-gray-500 underline">Clear</button>}
          </div>
        </div>
        {error && <div className="mt-3"><Box tone="bad">{error}</Box></div>}
        {done && <div className="mt-3"><Box tone="good">{done}</Box></div>}
      </div>}

      {showImport && rpb && plan && (
        <div className="bg-white border border-gray-200 rounded-lg p-4 space-y-4">
          <div className={CARD_TITLE + ""}>What the RPB says</div>
          {rpb.warnings.length > 0 && <Box tone="warn">Please check: {rpb.warnings.join(" ")}</Box>}
          <RpbFacts r={rpb} today={today} list={data.certificates} />

          {plan.mode === "new" ? (
            <div className="space-y-3 border-t border-gray-200 pt-4">
              <div className="text-sm font-medium text-gray-800">This grant is not in the system yet. Create it</div>
              <div className="grid gap-3 md:grid-cols-4">
                <label className="text-xs text-gray-600">Grant ID<input className={inp} value={draft.code} onChange={(e) => setDraft(Object.assign({}, draft, { code: e.target.value }))} /></label>
                <label className="text-xs text-gray-600">Funder<input className={inp} value={draft.funder} onChange={(e) => setDraft(Object.assign({}, draft, { funder: e.target.value }))} /></label>
                <label className="text-xs text-gray-600">Start date<input type="date" className={inp} value={draft.startDate} onChange={(e) => setDraft(Object.assign({}, draft, { startDate: e.target.value }))} /></label>
                <label className="text-xs text-gray-600">Spend-until date<input type="date" className={inp} value={draft.endDate} onChange={(e) => setDraft(Object.assign({}, draft, { endDate: e.target.value }))} /></label>
                <label className="text-xs text-gray-600 md:col-span-2">Title<input className={inp} value={draft.fullName} onChange={(e) => setDraft(Object.assign({}, draft, { fullName: e.target.value }))} /></label>
                <label className="text-xs text-gray-600">Indirect cost rate (%)<input type="number" className={inp} value={draft.idcPct} onChange={(e) => setDraft(Object.assign({}, draft, { idcPct: e.target.value }))} /></label>
                <label className="text-xs text-gray-600">Balance at forecast start ({String(fc0).slice(0, 10)})<input type="number" className={inp} value={draft.totalAward} onChange={(e) => setDraft(Object.assign({}, draft, { totalAward: e.target.value }))} /></label>
              </div>
              {codeTaken && <Box tone="bad">A grant with this Grant ID already exists. Change the Grant ID to continue.</Box>}
              {plan.startsBeforeForecast && <Box tone="warn">This grant started before the forecast start. Enter what was left in it on {String(fc0).slice(0, 10)} as the balance above. Budget years from before that date are left unticked below.</Box>}
            </div>
          ) : (
            <div className="space-y-3 border-t border-gray-200 pt-4">
              <div className="text-sm font-medium text-gray-800">This RPB matches grant {plan.grant.code}</div>
              {plan.sameAsOnFile && <Box tone="info">This same RPB (batch {rpb.batch}) is already on file for this grant.</Box>}
              {plan.fields.length === 0 ? (
                <div className="text-xs text-gray-600">The grant's dates and rate already match the RPB.</div>
              ) : (
                <table className="w-full">
                  <thead><tr><th className={th}></th><th className={th}>Field</th><th className={th}>In the system</th><th className={th}>On the RPB</th></tr></thead>
                  <tbody>
                    {plan.fields.map(function (f) {
                      return (
                        <tr key={f.key}>
                          <td className={td}><input type="checkbox" checked={!!fieldOn[f.key]} onChange={(e) => setFieldOn(Object.assign({}, fieldOn, { [f.key]: e.target.checked }))} /></td>
                          <td className={td + " font-medium"}>{f.label}</td><td className={td}>{f.showNow}</td><td className={td}>{f.showNext}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="text-sm font-medium text-gray-800">{plan.mode === "update" && !plan.firstRpb ? "Budget changes since the last RPB on file" : "Money in, from the RPB budget"}</div>
            {plan.mode === "update" && plan.firstRpb && (
              <div className="text-xs text-gray-600">
                This is the first RPB stored for this grant. Its money is probably entered already ({plan.existingInflows.length} money-in line{plan.existingInflows.length === 1 ? "" : "s"} in the system), so nothing is ticked. Tick a year only if it is missing.
              </div>
            )}
            {flows.length === 0 ? (
              <div className="text-xs text-gray-600">{plan.mode === "update" && !plan.firstRpb ? "No budget changes." : "No budget amounts to add."}</div>
            ) : (
              <table className="w-full">
                <thead><tr><th className={th}></th><th className={th}>From the RPB</th><th className={th}>Date it arrives</th><th className={thR}>Amount</th></tr></thead>
                <tbody>
                  {flows.map(function (f, i) {
                    return (
                      <tr key={f.key}>
                        <td className={td}><input type="checkbox" checked={!!f.on} onChange={(e) => setFlow(i, { on: e.target.checked })} /></td>
                        <td className={td}>{f.label}</td>
                        <td className={td}><input type="date" className={inp + " max-w-[170px]"} value={f.date} onChange={(e) => setFlow(i, { date: e.target.value })} /></td>
                        <td className={tdR}>{money(f.amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <Help>An RPB gives the budget for each year, not the day the money arrives. The date defaults to the start of the budget year. Change it if you know the instalment date.</Help>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <button onClick={() => handleApply(false)} disabled={plan.mode === "new" && !canCreate}
              className={"font-medium rounded-md px-4 py-2 text-sm text-white " + (plan.mode === "new" && !canCreate ? "bg-gray-300 cursor-not-allowed" : "bg-green-700 hover:bg-green-800")}>
              {plan.mode === "new" ? "Apply: create grant" : "Apply: update " + plan.grant.code}{chosenFlows.length ? " and add " + money(flowTotal) : ""}
            </button>
            <span className="text-xs text-gray-500">The RPB's details are kept on the grant either way.</span>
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

      {showOnFile && onFile.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div className={CARD_TITLE + ""}>RPBs on file <span className="text-gray-400 font-normal">({onFile.length})</span></div>
            <button onClick={() => setShowList(!showList)} className="text-xs text-blue-700 underline">{showList ? "Hide" : "Show"}</button>
          </div>
          {showList && <><table className="w-full mt-2">
            <thead><tr><th className={th}>Grant</th><th className={th}>RPB</th><th className={th}>Funds can be used until</th><th className={th}>Rate</th><th className={thR}>Budget total</th><th className={th + " pl-3"}>Certificates</th><th className={th}></th></tr></thead>
            <tbody>
              {onFile.map(function (g) {
                const certs = certLines(g.rpb.reviews, today, data.certificates);
                return [
                  <tr key={g.id}>
                    <td className={td + " font-medium whitespace-nowrap"}>{g.code}</td>
                    <td className={td + " whitespace-nowrap"}>{g.rpb.date} · {g.rpb.batch}</td>
                    <td className={td}>{g.rpb.spendUntil}</td>
                    <td className={td}>{g.rpb.rateText}</td>
                    <td className={tdR}>{g.rpb.total ? dollars(g.rpb.total.final) : ""}</td>
                    <td className={td + " pl-3 text-xs"}>{certs.length === 0 ? "None required" : certs.map(function (c) { return <div key={c.key} className={c.expired ? "text-red-600" : ""}>{c.text}</div>; })}</td>
                    <td className={td}><button className="text-xs text-blue-700 underline" onClick={() => setOpen(Object.assign({}, open, { [g.id]: !open[g.id] }))}>{open[g.id] ? "Hide" : "Details"}</button></td>
                  </tr>,
                  open[g.id] ? (
                    <tr key={g.id + "-d"}><td colSpan={7} className="py-3 px-3 bg-gray-50 border-b border-gray-200">
                      <RpbFacts r={g.rpb} today={today} list={data.certificates} />
                      <div className="text-[11px] text-gray-500 mt-3">
                        Read from {g.rpb.fileName || "the RPB"} on {String(g.rpb.importedAt || "").slice(0, 10)}{g.rpb.importedBy ? " by " + g.rpb.importedBy : ""}.
                        {Array.isArray(g.rpbHistory) && g.rpbHistory.length > 1 ? " Earlier RPBs: " + g.rpbHistory.slice(0, -1).map(function (h) { return h.date + " (" + h.batch + (h.total != null ? ", total " + money(h.total) : "") + ")"; }).join("; ") + "." : ""}
                      </div>
                    </td></tr>
                  ) : null,
                ];
              })}
            </tbody>
          </table>
          <div className="text-[11px] text-gray-500 mt-2">Certificate dates are as printed on the RPB unless the number is in the Certificates list in Settings, which is used when it is.</div></>}
        </div>
      )}
    </div>
  );
}
