/**
 * Lab GMS — RPIF card on an application
 * components/RpifBuilder.jsx
 *
 * Shows what will go in each box of UBC's Research Project Information Form
 * for this application, lets each person be counted in the right trainee box,
 * and downloads the filled form. The blank form is the official "no comments"
 * copy from UBC, kept with the app. Nothing here signs the form.
 */
import { useMemo, useRef, useState } from "react";
import { TH, TD, CARD_TITLE, SUB_TITLE, Help } from "./ui";
import { RPIF_GROUPS, planRpif, fillRpif, personRpifGroup, rpifGroupLabel } from "../lib/rpif";

const inp = "border border-gray-300 rounded-md px-2 py-1 text-sm bg-white w-full";
const lab = "text-xs text-gray-600";
const btn = "font-medium rounded-md px-4 py-2 text-sm bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50";
const SECTIONS = { A: "A. Principal Investigator", B: "B. Project details", C: "C. Resource implications", D: "D. Certifications", E: "E. Type of funding", F: "F. Contact", G: "G. Conflict of interest", H: "H. Additional information", I: "I. Signatures" };

export default function RpifBuilder({ app, program, calc, data, today, upd, updRow, saveFile, fileTitle }) {
  const opts = app.rpif || {};
  const setOpt = function (k, v) { upd(function (a) { return { rpif: Object.assign({}, a.rpif || {}, { [k]: v }) }; }); };
  const plan = useMemo(function () { return planRpif(app, program, calc, data, today); }, [app, program, calc, data, today]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const fileRef = useRef(null);
  const people = app.people || [];
  const bad = plan.problems.filter(function (p) { return p.level === "bad"; });

  async function make(bytes) {
    setBusy(true); setError(""); setResult(null);
    try {
      let tpl = bytes;
      if (!tpl) {
        const r = await fetch("/rpif-blank.pdf");
        if (!r.ok) throw new Error("The blank form could not be loaded.");
        tpl = new Uint8Array(await r.arrayBuffer());
      }
      const out = await fillRpif(tpl, plan);
      saveFile(out.bytes, "application/pdf", "RPIF - " + fileTitle + ".pdf");
      setResult(out);
    } catch (e) {
      setError(bytes ? "That file could not be filled. It needs to be UBC's blank RPIF, the fillable PDF." : "The form could not be filled: " + (e && e.message ? e.message : "unknown problem") + ".");
    }
    setBusy(false);
  }
  function onOwnForm(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    f.arrayBuffer().then(function (b) { make(new Uint8Array(b)); });
  }

  const countText = RPIF_GROUPS.filter(function (g) { return plan.counts[g[0]] > 0; }).map(function (g) { return g[1] + ": " + plan.counts[g[0]]; }).join(", ");
  const bySection = {};
  plan.fills.forEach(function (f) { (bySection[f.section] = bySection[f.section] || []).push(f); });

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4">
      <div className="flex items-center justify-between gap-3 flex-wrap mb-1">
        <div className={CARD_TITLE}>RPIF</div>
        <button className={btn} disabled={busy || bad.length > 0} onClick={() => make(null)}>{busy ? "Filling..." : "Download filled RPIF (PDF)"}</button>
      </div>
      <Help>UBC's Research Project Information Form, filled from this application: the PI details and certificates in Settings, the funding program, and the final budget in the Budget step. It fills the same boxes as the lab's last CIHR form and never signs anything.</Help>

      <div className="grid gap-3 md:grid-cols-3 mb-4">
        <label className={lab}>Is the sponsor's own application form attached?
          <select className={inp} value={opts.ownForm === "No" ? "No" : "Yes"} onChange={(e) => setOpt("ownForm", e.target.value)}>
            <option value="Yes">Yes: sections F, G and H are skipped</option><option value="No">No: F, G and H are needed</option>
          </select>
        </label>
        <label className={lab}>Community-based research project?
          <select className={inp} value={opts.community === "Yes" ? "Yes" : "No"} onChange={(e) => setOpt("community", e.target.value)}><option>No</option><option>Yes</option></select>
        </label>
        <label className={lab}>Fellowship recipient (only for a student or trainee fellowship)
          <input className={inp} value={opts.traineeName || ""} onChange={(e) => setOpt("traineeName", e.target.value)} />
        </label>
      </div>

      <div className={SUB_TITLE}>Trainees and staff counted on the form</div>
      <Help>Everyone in the People step is counted once, in the box for their role. Change the box here, or choose Not counted. To count someone who is not in Lab Members yet, add them in the People step with "Add someone to be hired".</Help>
      {people.length === 0 ? <div className="text-sm text-gray-500 mb-3">No people on this application yet, so the form will say no trainees are involved.</div> : (
        <div className="overflow-x-auto mb-1">
          <table className="w-full">
            <thead><tr><th className={TH}>Name</th><th className={TH}>Role</th><th className={TH}>Counted as</th></tr></thead>
            <tbody>
              {people.map(function (p) {
                return (
                  <tr key={p.id}>
                    <td className={TD}>{p.label || "Unnamed"}{!p.personId && <span className="text-[11px] text-gray-400"> · to be hired</span>}</td>
                    <td className={TD}>{p.role || ""}</td>
                    <td className={TD}>
                      <select aria-label={"RPIF box for " + (p.label || "this person")} className={inp + " max-w-[220px]"} value={personRpifGroup(p)} onChange={(e) => updRow("people", p.id, { rpifGroup: e.target.value })}>
                        {RPIF_GROUPS.map(function (g) { return <option key={g[0]} value={g[0]}>{g[1]}</option>; })}
                        <option value="none">Not counted</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="text-sm text-gray-800 mb-4">{countText ? "On the form: " + countText + "." : "On the form: no trainees or staff."}</div>

      {plan.problems.map(function (p, i) {
        return <div key={i} className={"text-sm rounded-md px-3 py-2 mb-2 border " + (p.level === "bad" ? "bg-red-50 border-red-200 text-red-800" : "bg-amber-50 border-amber-200 text-amber-800")}>{p.text}</div>;
      })}
      {error && <div className="text-sm rounded-md px-3 py-2 mb-2 border bg-red-50 border-red-200 text-red-800">{error}</div>}
      {result && (
        <div className="text-sm rounded-md px-3 py-2 mb-2 border bg-green-50 border-green-200 text-green-800">
          Downloaded. {result.done} boxes filled.
          {result.missing.length > 0 && <span> Not found on this copy of the form, so fill by hand: {result.missing.join(", ")}.</span>}
          {result.altered.length > 0 && <span> Some characters could not be printed and show as a question mark in: {result.altered.join(", ")}.</span>}
          <span> Open it in Adobe Acrobat to check and sign.</span>
        </div>
      )}

      <button className="text-sm text-blue-700 hover:underline" onClick={() => setOpen(!open)}>{open ? "Hide what goes in each box" : "Show what goes in each box (" + plan.fills.length + " filled, " + plan.blanks.length + " left for you)"}</button>
      {open && (
        <div className="mt-2 grid gap-4 md:grid-cols-2">
          <div>
            <div className={SUB_TITLE + " mb-1"}>Filled for you</div>
            <table className="w-full">
              <tbody>
                {Object.keys(SECTIONS).filter(function (s) { return bySection[s]; }).map(function (s) {
                  return [<tr key={s}><td colSpan={2} className="pt-2 pb-1 text-xs font-medium text-gray-500 uppercase tracking-wide">{SECTIONS[s]}</td></tr>].concat(bySection[s].map(function (f, i) {
                    return <tr key={s + i}><td className={TD + " w-1/2"}>{f.label}</td><td className={TD + " font-medium"}>{f.show}</td></tr>;
                  }));
                })}
              </tbody>
            </table>
          </div>
          <div>
            <div className={SUB_TITLE + " mb-1"}>Left blank for you</div>
            <table className="w-full">
              <tbody>
                {plan.blanks.map(function (b, i) { return <tr key={i}><td className={TD + " w-2/5"}>{b.section}. {b.label}</td><td className={TD + " text-gray-600"}>{b.why}</td></tr>; })}
              </tbody>
            </table>
            <div className="text-xs text-gray-500 mt-3">
              The blank form is UBC's "no comments" copy. If UBC issues a new version,{" "}
              <button className="text-blue-700 underline" onClick={() => fileRef.current && fileRef.current.click()}>fill a blank form from your computer</button> instead.
              <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={onOwnForm} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
