/**
 * Lab GMS — submission package
 * components/PackageBuilder.jsx
 *
 * The last step of an application: the parts of the submission in order,
 * combined into one PDF. The RPIF, budget and justification are made from the
 * application. Other documents are added from the computer and are combined in
 * the browser; they are never uploaded or stored.
 */
import { useMemo, useRef, useState } from "react";
import { CARD_TITLE, Help } from "./ui";
import { planRpif, fillRpif } from "../lib/rpif";
import { buildJustificationBlocks } from "../lib/budget-docx";
import { budgetPdf, justificationPdf, buildPackage, canCombine, businessDaysBefore } from "../lib/package";

// kind: "rpif" is made here or replaced by a signed copy; "system" is made here; "upload" is added from the computer.
export const PACKAGE_PARTS = [
  { k: "rpif", label: "RPIF", kind: "rpif", note: "Filled from this application and still fillable, so it can be signed inside the package." },
  { k: "applicant", label: "Applicant info", kind: "upload", note: "If the sponsor asks for it." },
  { k: "application", label: "Application or summary pages", kind: "upload", note: "The full application, or a draft and the summary pages." },
  { k: "budget", label: "Budget", kind: "system", note: "The table from the Budget and checks step." },
  { k: "justification", label: "Budget justification", kind: "system", note: "The wording from the Budget and checks step." },
  { k: "quotes", label: "Quotes", kind: "upload", note: "Quotes for equipment or services, if any." },
  { k: "letters", label: "Letters of support", kind: "upload", note: "Signed partner letters, if any." },
  { k: "ethics", label: "Ethics and certificate pages", kind: "upload", note: "If the sponsor asks for them." },
  { k: "other", label: "Other documents", kind: "upload", note: "Anything else that goes with the submission." },
];

const btn = "font-medium rounded-md px-4 py-2 text-sm bg-blue-700 text-white hover:bg-blue-800";
const btnS = "font-medium rounded-md px-3 py-1 text-xs bg-gray-100 text-gray-700 hover:bg-gray-200";
function sizeText(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; }

export default function PackageBuilder({ app, program, calc, data, today, userName, upd, saveFile, fileTitle, files, setFiles }) {
  const pkg = app.pkg || {};
  const order = useMemo(function () {
    const known = PACKAGE_PARTS.map(function (p) { return p.k; });
    // The RPIF is always the first document. Everything else follows in the saved order.
    const saved = ["rpif"].concat((Array.isArray(pkg.order) ? pkg.order : []).filter(function (k) { return known.indexOf(k) >= 0 && k !== "rpif"; }));
    return saved.concat(known.filter(function (k) { return saved.indexOf(k) < 0; })).map(function (k) { return PACKAGE_PARTS.find(function (p) { return p.k === k; }); });
  }, [pkg.order]);
  const off = pkg.off || {};
  const plan = useMemo(function () { return planRpif(app, program, calc, data, today); }, [app, program, calc, data, today]);
  const rpifBad = plan.problems.filter(function (p) { return p.level === "bad"; });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [skipped, setSkipped] = useState("");
  const pickers = useRef({});

  function setPkg(patch) { upd(function (a) { return { pkg: Object.assign({}, a.pkg || {}, patch) }; }); }
  function move(k, by) {
    const ks = order.map(function (p) { return p.k; });
    const i = ks.indexOf(k), j = i + by;
    if (k === "rpif" || j < 1 || j >= ks.length) return;
    ks.splice(j, 0, ks.splice(i, 1)[0]);
    setPkg({ order: ks }); setResult(null);
  }
  function toggle(k, on) { setPkg({ off: Object.assign({}, off, { [k]: !on }) }); setResult(null); }
  async function addFiles(k, list) {
    const picked = Array.from(list || []);
    const bad = picked.filter(function (f) { return !canCombine(f); }).map(function (f) { return f.name; });
    setSkipped(bad.length ? bad.join(", ") + (bad.length === 1 ? " was" : " were") + " not added. Only PDF, PNG and JPEG files can be combined: save Word or Excel files as PDF first." : "");
    const read = [];
    for (const f of picked) { if (canCombine(f)) read.push({ name: f.name, type: f.type, size: f.size, bytes: new Uint8Array(await f.arrayBuffer()) }); }
    if (!read.length) return;
    setFiles(function (prev) { const next = Object.assign({}, prev); next[k] = (k === "rpif" ? [] : (prev[k] || [])).concat(k === "rpif" ? read.slice(0, 1) : read); return next; });
    setResult(null);
  }
  function removeFile(k, i) { setFiles(function (prev) { const next = Object.assign({}, prev); next[k] = (prev[k] || []).filter(function (_, n) { return n !== i; }); return next; }); setResult(null); }

  // What each part will put in the package, as it stands now.
  function stateOf(p) {
    const mine = files[p.k] || [];
    if (p.kind === "upload") return { on: mine.length > 0, text: mine.length ? "" : "Nothing added" };
    if (p.kind === "rpif") {
      if (mine.length) return { on: true, text: "Using the copy you added" };
      if (off.rpif) return { on: false, text: "Left out" };
      if (rpifBad.length) return { on: false, text: "Cannot be filled yet: " + rpifBad.length + " thing" + (rpifBad.length === 1 ? "" : "s") + " missing, listed in the RPIF step" };
      return { on: true, text: "Filled from this application, ready to sign" };
    }
    if (off[p.k]) return { on: false, text: "Left out" };
    return { on: true, text: "Made from this application" };
  }
  const included = order.filter(function (p) { return stateOf(p).on; });

  async function build() {
    setBusy(true); setError(""); setResult(null);
    try {
      const meta = { date: today, by: userName || "" };
      const parts = [];
      for (const p of included) {
        const mine = files[p.k] || [];
        if (mine.length) parts.push({ label: p.label, files: mine, keepForm: p.k === "rpif" });
        else if (p.k === "rpif") {
          const r = await fetch("/rpif-blank.pdf");
          if (!r.ok) throw new Error("The blank RPIF could not be loaded.");
          const filled = await fillRpif(new Uint8Array(await r.arrayBuffer()), plan);
          parts.push({ label: p.label, files: [{ name: "RPIF.pdf", type: "application/pdf", bytes: filled.bytes }], keepForm: true });
        } else if (p.k === "budget") parts.push({ label: p.label, files: [{ name: "Budget.pdf", type: "application/pdf", bytes: await budgetPdf(app, program, calc, meta) }] });
        else if (p.k === "justification") parts.push({ label: p.label, files: [{ name: "Justification.pdf", type: "application/pdf", bytes: await justificationPdf(buildJustificationBlocks(app, program, calc, meta)) }] });
      }
      const out = await buildPackage(parts);
      saveFile(out.bytes, "application/pdf", "Package - " + fileTitle + ".pdf");
      setResult(out);
    } catch (e) {
      setError("The package could not be made: " + (e && e.message ? e.message : "unknown problem") + ".");
    }
    setBusy(false);
  }

  const d5 = businessDaysBefore(app.deadline, 5), d2 = businessDaysBefore(app.deadline, 2);

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4" data-package>
      <div className="flex items-center justify-between mb-1 flex-wrap gap-2">
        <div className={CARD_TITLE}>Submission package</div>
        <button className={btn} onClick={build} disabled={busy || included.length === 0} style={busy || included.length === 0 ? { opacity: 0.5 } : {}}>{busy ? "Combining..." : "Download package (PDF)"}</button>
      </div>
      <Help>One PDF with the RPIF first and the other parts after it, in the order below. ORS asks for the fully signed RPIF, a copy of the application with all attachments, and the final budget. The RPIF, budget and justification are made from this application, and the RPIF stays fillable so it can be signed in the combined file. Other documents are added from your computer: they are combined in this browser and are not uploaded or stored, so they need to be added again if you leave this application or refresh the page. Only PDF, PNG and JPEG files can be combined.</Help>

      <div className="text-sm text-gray-800 mb-3" data-ors-deadline>
        {app.deadline
          ? <span>Sponsor deadline {app.deadline}. ORS needs the package by 4:30 pm on <b>{d5}</b> for a major competition in a peak period (5 business days), or <b>{d2}</b> otherwise (2 business days). Weekends are skipped; statutory holidays are not counted.</span>
          : <span className="text-gray-600">Add the sponsor deadline in the Details step to see when ORS needs this.</span>}
      </div>

      <table className="w-full">
        <thead><tr>
          <th className="text-left text-xs uppercase tracking-wide text-gray-600 font-medium py-2 pr-2 w-10">Order</th>
          <th className="text-left text-xs uppercase tracking-wide text-gray-600 font-medium py-2 pr-2">Part</th>
          <th className="text-left text-xs uppercase tracking-wide text-gray-600 font-medium py-2 pr-2">In the package</th>
          <th className="py-2"></th>
        </tr></thead>
        <tbody>
          {order.map(function (p, i) {
            const st = stateOf(p), mine = files[p.k] || [];
            return (
              <tr key={p.k} className="border-t border-gray-100 align-top">
                <td className="py-2 pr-2 text-sm text-gray-600 tabular-nums">{st.on ? included.indexOf(p) + 1 : ""}</td>
                <td className="py-2 pr-2">
                  <div className={"text-sm font-medium " + (st.on ? "text-gray-900" : "text-gray-600")}>{p.label}</div>
                  <div className="text-xs text-gray-600">{p.note}</div>
                </td>
                <td className="py-2 pr-2 text-sm text-gray-800">
                  {st.text && <div className={st.on ? "" : "text-gray-600"}>{st.text}</div>}
                  {mine.map(function (f, n) {
                    return <div key={n} className="flex items-center gap-2"><span className="truncate max-w-[320px]">{f.name}</span><span className="text-xs text-gray-600">{sizeText(f.size || f.bytes.length)}</span><button className="text-xs text-blue-700 underline" aria-label={"Remove " + f.name} onClick={() => removeFile(p.k, n)}>Remove</button></div>;
                  })}
                </td>
                <td className="py-2 text-right whitespace-nowrap">
                  {p.kind !== "upload" && !mine.length && !(p.kind === "rpif" && rpifBad.length) && (
                    <label className="inline-flex items-center gap-1 text-xs text-gray-700 mr-2"><input type="checkbox" checked={!off[p.k]} onChange={(e) => toggle(p.k, e.target.checked)} />Include</label>
                  )}
                  {p.kind !== "system" && (
                    <span>
                      <input ref={function (el) { pickers.current[p.k] = el; }} type="file" aria-label={"Files for " + p.label} accept="application/pdf,.pdf,image/png,image/jpeg" multiple={p.kind === "upload"} className="hidden"
                        onChange={(e) => { const l = e.target.files; addFiles(p.k, l); e.target.value = ""; }} />
                      <button className={btnS + " mr-2"} onClick={() => pickers.current[p.k] && pickers.current[p.k].click()}>{p.kind === "rpif" ? (mine.length ? "Replace my RPIF" : "Use my own RPIF") : "Add files"}</button>
                    </span>
                  )}
                  {p.k === "rpif" ? <span className="inline-block text-xs text-gray-600 w-[74px] text-center">Always first</span> : <span>
                    <button className={btnS + " mr-1"} aria-label={"Move " + p.label + " up"} disabled={i <= 1} style={i <= 1 ? { opacity: 0.4 } : {}} onClick={() => move(p.k, -1)}>↑</button>
                    <button className={btnS} aria-label={"Move " + p.label + " down"} disabled={i === order.length - 1} style={i === order.length - 1 ? { opacity: 0.4 } : {}} onClick={() => move(p.k, 1)}>↓</button>
                  </span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {skipped && <div role="alert" className="mt-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-1.5">{skipped}</div>}
      {error && <div role="alert" className="mt-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-1.5">{error}</div>}
      {result && (
        <div role="status" className="mt-3 text-sm text-green-800 bg-green-50 border border-green-200 rounded-md px-3 py-1.5">
          Downloaded. {result.pages} page{result.pages === 1 ? "" : "s"}: {result.parts.map(function (r) { return r.label + " (" + (r.pages === 1 ? "page " + r.from : "pages " + r.from + " to " + (r.from + r.pages - 1)) + ")"; }).join(", ")}.
          {result.fillable ? " The RPIF can be signed in this file." : ""}
          {result.problems.length > 0 && <div className="text-amber-800 mt-1">{result.problems.join(" ")}</div>}
        </div>
      )}
      <div className="text-xs text-gray-600 mt-3">The RPIF stays fillable in the package, so each person can read the other documents and then sign the RPIF in Acrobat, in the same file. Any other fillable PDF you add is locked as it reads now. To carry on with an RPIF that is already partly signed, use "Use my own RPIF".</div>
    </div>
  );
}
