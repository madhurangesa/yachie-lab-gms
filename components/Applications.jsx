/**
 * Lab GMS — grant applications
 * components/Applications.jsx
 *
 * Two views:
 *   Applications      planned grants: people, costs, budget, Excel export
 *   Funding programs  one card per program with its rules (the "aggregator")
 *
 * A planned application never touches real grant balances.
 */
import { useMemo, useState } from "react";
import { dollars, localToday, TH, TH_R, TD, TD_R, CARD_TITLE, SUB_TITLE, Help, byLastName } from "./ui";
import { STARTER_PROGRAMS, SPONSOR_TYPES, sponsorLabel, programStale, calcBudget, checkBudget, blankApplication, yearsOf, budgetCats, programLines } from "../lib/budget";
import { buildBudgetWorkbook } from "../lib/budget-xlsx";
import { buildJustificationDocx } from "../lib/budget-docx";
import { certTypeLabel, certState } from "./RpifSettings";
import RpifBuilder from "./RpifBuilder";
import Justification from "./Justification";
import PackageBuilder from "./PackageBuilder";
import { HIRE_TYPES, typicalMonthly } from "../lib/rpif";

const inp = "border border-gray-300 rounded-md px-2 py-1 text-sm bg-white w-full";
const inb = "border border-gray-300 rounded-md px-2 py-1 text-sm bg-white"; // same box without a set width
const lab = "text-xs text-gray-600";
const btn = "font-medium rounded-md px-4 py-2 text-sm bg-blue-700 text-white hover:bg-blue-800";
const btn2 = "font-medium rounded-md px-4 py-2 text-sm bg-gray-100 text-gray-700 hover:bg-gray-200";
const btnS = "font-medium rounded-md px-3 py-1 text-xs bg-gray-100 text-gray-700 hover:bg-gray-200";
const STATUSES = [["draft", "Draft"], ["submitted", "Submitted"], ["awarded", "Awarded"], ["declined", "Declined"]];

function AskDelete({ onDelete, what }) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button title={"More: delete " + what} aria-label={"Delete " + what} onClick={() => setAsk(true)} className="px-2 py-1 text-sm leading-none text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md align-middle">⋯</button>;
  return (
    <span className="inline-flex items-center gap-1 text-xs align-middle">
      <span className="text-gray-600">Delete?</span>
      <button onClick={() => { setAsk(false); onDelete(); }} className="px-2 py-1 rounded-md bg-red-600 text-white hover:bg-red-700">Yes</button>
      <button onClick={() => setAsk(false)} className="px-2 py-1 rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200">No</button>
    </span>
  );
}
const STEPS = [["details", "Details"], ["people", "People"], ["costs", "Costs"], ["budget", "Budget and checks"], ["rpif", "RPIF"], ["package", "Package"]];
function Sum({ label, value, strong }) {
  return <div className="text-right"><div className="text-xs text-gray-600">{label}</div><div className={"tabular-nums " + (strong ? "text-lg font-semibold text-gray-900" : "text-sm font-medium text-gray-800")}>{value}</div></div>;
}
function Note({ level, children }) {
  const tones = { bad: "bg-red-50 border-red-200 text-red-700", warn: "bg-amber-50 border-amber-200 text-amber-800", info: "bg-blue-50 border-blue-200 text-blue-800" };
  return <div className={"border rounded-md px-3 py-1.5 text-sm " + (tones[level] || tones.info)}>{children}</div>;
}
function pctText(v) { return (Math.round((parseFloat(v) || 0) * 10000) / 100) + "%"; }

/* ------------------------------------------------------------------ */
/* Funding programs                                                     */
/* ------------------------------------------------------------------ */
function ProgramForm({ p, data, onChange, onDone }) {
  const lines = programLines(p, data);
  const cats = lines.cost;
  const set = function (k, v) { onChange(Object.assign({}, p, { [k]: v })); };
  const bad = p.ineligibleCats || [];
  // The two lists are typed one line per row. The text is kept as typed, and the saved list drops empty rows.
  const [personText, setPersonText] = useState(lines.ownPerson ? lines.person.join("\n") : "");
  const [costText, setCostText] = useState(lines.ownCost ? lines.cost.join("\n") : "");
  const toList = function (t) { return t.split("\n").map(function (x) { return x.trim(); }).filter(Boolean); };
  // Saving either list also fixes the other and the rounding on the card, so a starter card stops borrowing the starter's lines.
  const setLines = function (pt, ct, rt) { onChange(Object.assign({}, p, { personLines: toList(pt), costLines: toList(ct), roundTo: rt })); };
  return (
    <div className="border border-blue-200 rounded-lg p-4 bg-blue-50/40 space-y-3">
      <div className="grid gap-3 md:grid-cols-4">
        <label className={lab + " md:col-span-2"}>Card name<input className={inp} value={p.name || ""} onChange={(e) => set("name", e.target.value)} /></label>
        <label className={lab}>Funder<input className={inp} value={p.funder || ""} onChange={(e) => set("funder", e.target.value)} /></label>
        <label className={lab}>Program<input className={inp} value={p.program || ""} onChange={(e) => set("program", e.target.value)} /></label>
        <label className={lab}>Sponsor type (RPIF budget row)
          <select className={inp} value={p.sponsorType || ""} onChange={(e) => set("sponsorType", e.target.value)}>
            <option value="">Choose...</option>{SPONSOR_TYPES.map(function (s) { return <option key={s[0]} value={s[0]}>{s[1]}</option>; })}
          </select>
        </label>
        <label className={lab}>Indirect costs
          <select className={inp} value={p.idcMode || "none"} onChange={(e) => set("idcMode", e.target.value)}>
            <option value="none">None added</option><option value="separate">Added as its own line</option>
          </select>
        </label>
        <label className={lab}>Indirect rate (% of direct costs)
          <input type="number" className={inp} disabled={p.idcMode !== "separate"} value={p.idcMode === "separate" ? Math.round((parseFloat(p.idcRate) || 0) * 10000) / 100 : ""} onChange={(e) => set("idcRate", (parseFloat(e.target.value) || 0) / 100)} />
        </label>
        <label className={lab}>Maximum length (months)<input type="number" className={inp} value={p.maxMonths || ""} onChange={(e) => set("maxMonths", e.target.value)} /></label>
        <label className={lab}>Maximum total ($)<input type="number" className={inp} value={p.maxTotal || ""} onChange={(e) => set("maxTotal", e.target.value)} /></label>
        <label className={lab}>Maximum direct costs per year ($)<input type="number" className={inp} value={p.maxDirectPerYear || ""} onChange={(e) => set("maxDirectPerYear", e.target.value)} /></label>
        <label className={lab}>Source link<input className={inp} value={p.sourceUrl || ""} onChange={(e) => set("sourceUrl", e.target.value)} /></label>
        <label className={lab}>Last checked<input type="date" className={inp} value={p.checkedOn || ""} onChange={(e) => set("checkedOn", e.target.value)} /></label>
      </div>
      <div className="border border-gray-200 bg-white rounded-md p-3">
        <div className="text-sm font-medium text-gray-800">Budget lines on the sponsor's form</div>
        <Help>Type the lines exactly as the sponsor's budget form names them, one per row. An application on this program then offers these lines, and the budget comes out in the sponsor's layout. Leave both empty to use one Personnel line and the lab's general budget categories.</Help>
        <div className="grid gap-3 md:grid-cols-3">
          <label className={lab}>Personnel lines
            <textarea rows={Math.max(3, personText.split("\n").length)} className={inp} placeholder={"for example\nResearch Staff\nTrainees"} value={personText} onChange={(e) => { setPersonText(e.target.value); setLines(e.target.value, costText, lines.roundTo); }} />
          </label>
          <label className={lab}>Cost lines
            <textarea rows={Math.max(3, costText.split("\n").length)} className={inp} placeholder={"for example\nConsumables\nNon-consumables\nKnowledge Translation\nOther"} value={costText} onChange={(e) => { setCostText(e.target.value); setLines(personText, e.target.value, lines.roundTo); }} />
          </label>
          <label className={lab}>Rounding on the sponsor's form
            <select className={inp} value={String(lines.roundTo || 0)} onChange={(e) => setLines(personText, costText, parseFloat(e.target.value) || 0)}>
              <option value="0">None: exact dollars</option><option value="100">Each line to the nearest $100</option><option value="1000">Each line to the nearest $1,000</option>
            </select>
            <span className="block mt-1 text-[11px] text-gray-500">When set, the budget shows a Sponsor form column with each line as a rounded total for the whole term.</span>
          </label>
        </div>
      </div>
      <label className={lab + " block"}>Rules and notes
        <textarea rows={3} className={inp} value={p.rules || ""} onChange={(e) => set("rules", e.target.value)} />
      </label>
      <div>
        <div className={lab + " mb-1"}>Does this program refuse to pay for any of these lines? Tick those. A budget that uses a ticked line on this program gets a red warning. Leave everything unticked if the program has no such restriction.</div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {cats.map(function (c) {
            const on = bad.indexOf(c) >= 0;
            return <label key={c} className="text-xs text-gray-700 inline-flex items-center gap-1"><input type="checkbox" checked={on} onChange={(e) => set("ineligibleCats", e.target.checked ? bad.concat([c]) : bad.filter(function (x) { return x !== c; }))} />{c}</label>;
          })}
        </div>
      </div>
      <div className="flex gap-2"><button className={btn} onClick={onDone}>Close</button></div>
    </div>
  );
}

function Programs({ data, setData, makeId, today }) {
  const programs = Array.isArray(data.programs) ? data.programs : [];
  const [editId, setEditId] = useState(null);
  const haveKeys = {};
  programs.forEach(function (p) { if (p.key) haveKeys[p.key] = true; });
  const missing = STARTER_PROGRAMS.filter(function (s) { return !haveKeys[s.key]; });

  function save(list) { setData(function (prev) { const next = Object.assign({}, prev); next.programs = typeof list === "function" ? list(Array.isArray(prev.programs) ? prev.programs : []) : list; return next; }); }
  function addStarters() { save(function (cur) { return cur.concat(missing.map(function (s) { return Object.assign({}, s, { id: makeId(), starter: true }); })); }); }
  function addBlank() {
    const id = makeId();
    save(function (cur) { return cur.concat([{ id: id, name: "New program", funder: "", program: "", sponsorType: "", idcRate: 0, idcMode: "none", maxTotal: "", maxDirectPerYear: "", maxMonths: "", ineligibleCats: [], rules: "", sourceUrl: "", checkedOn: "" }]); });
    setEditId(id);
  }
  function update(p) { save(function (cur) { return cur.map(function (x) { return x.id === p.id ? p : x; }); }); }
  function remove(id) { save(function (cur) { return cur.filter(function (x) { return x.id !== id; }); }); if (editId === id) setEditId(null); }
  const usedBy = function (id) { return (data.applications || []).filter(function (a) { return a.programId === id; }).length; };

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4">
      <div className="flex items-center justify-between mb-1 flex-wrap gap-2">
        <div className={CARD_TITLE}>Funding programs</div>
        <div className="flex gap-2">
          {missing.length > 0 && <button className={btn2} onClick={addStarters}>Add {missing.length} starter card{missing.length === 1 ? "" : "s"}</button>}
          <button className={btn} onClick={addBlank}>+ Add program</button>
        </div>
      </div>
      <Help>
        One card per program you apply to, with its rules. Budgets use the card you pick. The cards are a checklist to speed you up: the sponsor's current guide always wins.
        A card not checked for over a year is flagged.
      </Help>
      {programs.length === 0 ? (
        <div className="text-sm text-gray-500">No programs yet. Add the starter cards to begin, then check each one against the sponsor's guide.</div>
      ) : (
        <table className="w-full">
          <thead><tr><th className={TH}>Program</th><th className={TH}>Sponsor type</th><th className={TH}>Indirect costs</th><th className={TH}>Limits</th><th className={TH}>Last checked</th><th className={TH}></th></tr></thead>
          <tbody>
            {programs.map(function (p) {
              const stale = programStale(p, today);
              const limits = [parseFloat(p.maxTotal) ? dollars(parseFloat(p.maxTotal)) + " total" : "", parseFloat(p.maxDirectPerYear) ? dollars(parseFloat(p.maxDirectPerYear)) + " direct a year" : "", parseFloat(p.maxMonths) ? parseFloat(p.maxMonths) + " months" : ""].filter(Boolean).join(", ");
              return [
                <tr key={p.id}>
                  <td className={TD}><div className="font-medium">{p.name}</div><div className="text-xs text-gray-500">{p.funder}</div>
                    {(function () { const l = programLines(p, data); return l.ownCost || l.ownPerson ? <div className="text-[11px] text-gray-500 mt-0.5">Lines: {l.person.concat(l.cost).join(", ")}{l.roundTo ? " (rounded to " + dollars(l.roundTo) + ")" : ""}</div> : <div className="text-[11px] text-gray-400 mt-0.5">Uses the general budget categories</div>; })()}</td>
                  <td className={TD}>{sponsorLabel(p.sponsorType)}</td>
                  <td className={TD}>{p.idcMode === "separate" ? pctText(p.idcRate) + " of direct" : "None"}</td>
                  <td className={TD + " text-xs"}>{limits || <span className="text-gray-400">None set</span>}</td>
                  <td className={TD + " whitespace-nowrap text-xs " + (stale ? "text-amber-700 font-medium" : "text-gray-600")}>{p.checkedOn || "Never"}{stale ? " (check again)" : ""}</td>
                  <td className={TD + " whitespace-nowrap text-right"}>
                    <button className="text-xs text-blue-700 underline mr-2" onClick={() => setEditId(editId === p.id ? null : p.id)}>{editId === p.id ? "Close" : "Open"}</button>
                    {usedBy(p.id) ? <span className="text-xs text-gray-400" title="Used by an application, so it cannot be deleted">in use</span> : <AskDelete what="this program card" onDelete={() => remove(p.id)} />}
                  </td>
                </tr>,
                editId === p.id ? (
                  <tr key={p.id + "-e"}><td colSpan={6} className="py-3">
                    <ProgramForm p={p} data={data} onChange={update} onDone={() => setEditId(null)} />
                    {p.sourceUrl && <div className="text-xs mt-2"><a className="text-blue-700 underline" href={p.sourceUrl} target="_blank" rel="noreferrer">Open the source page</a></div>}
                  </td></tr>
                ) : (
                  null
                ),
              ];
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Budget categories                                                    */
/* ------------------------------------------------------------------ */
function Categories({ data, setData }) {
  const cats = budgetCats(data);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const uses = function (c) {
    let n = 0;
    (data.applications || []).forEach(function (a) { (a.costs || []).forEach(function (r) { if (r.category === c) n++; }); });
    return n;
  };
  function add() {
    const v = name.trim();
    if (!v) return;
    if (cats.find(function (k) { return k.toLowerCase() === v.toLowerCase(); })) { setMsg("That category is already in the list."); return; }
    setData(function (prev) { const next = Object.assign({}, prev); next.budgetCats = budgetCats(prev).concat([v]); return next; });
    setName(""); setMsg("");
  }
  // Renaming carries through to every application and program card that uses the category.
  function rename(oldName, newName) {
    const v = newName.trim();
    if (!v || v === oldName) return;
    if (cats.find(function (k) { return k !== oldName && k.toLowerCase() === v.toLowerCase(); })) { setMsg("There is already a category called " + v + "."); return; }
    setMsg("");
    setData(function (prev) {
      const next = Object.assign({}, prev);
      next.budgetCats = budgetCats(prev).map(function (k) { return k === oldName ? v : k; });
      next.applications = (prev.applications || []).map(function (a) { return Object.assign({}, a, { costs: (a.costs || []).map(function (r) { return r.category === oldName ? Object.assign({}, r, { category: v }) : r; }) }); });
      next.programs = (prev.programs || []).map(function (p) { return Object.assign({}, p, { ineligibleCats: (p.ineligibleCats || []).map(function (k) { return k === oldName ? v : k; }) }); });
      return next;
    });
  }
  function remove(c) {
    setData(function (prev) {
      const next = Object.assign({}, prev);
      next.budgetCats = budgetCats(prev).filter(function (k) { return k !== c; });
      next.programs = (prev.programs || []).map(function (p) { return Object.assign({}, p, { ineligibleCats: (p.ineligibleCats || []).filter(function (k) { return k !== c; }) }); });
      return next;
    });
  }
  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4 max-w-2xl">
      <div className={CARD_TITLE}>Budget categories</div>
      <Help>
        The lab's general cost categories. They are used for any program whose card has no budget lines of its own. A program with its own lines (CIHR, for example) uses those instead. This list is separate from the detailed categories on the Research tab.
        The starting list comes from the lab's past budgets. Rename one by typing over it. A category used by an application cannot be deleted.
      </Help>
      <div className="flex items-center gap-2 mb-3">
        <input aria-label="New category" className={inp + " max-w-xs"} placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        <button className={btn} onClick={add}>+ Add category</button>
      </div>
      {msg && <div className="mb-2"><Note level="warn">{msg}</Note></div>}
      <table className="w-full">
        <thead><tr><th className={TH}>Category</th><th className={TH}>Used by</th><th className={TH}></th></tr></thead>
        <tbody>
          {cats.map(function (c) {
            const n = uses(c);
            return (
              <tr key={c}>
                <td className={TD}><input aria-label={"Name of category " + c} className={inp} defaultValue={c} onBlur={(e) => { if (e.target.value.trim() !== c) rename(c, e.target.value); }} onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} /></td>
                <td className={TD + " text-xs text-gray-500 whitespace-nowrap"}>{n ? n + " cost line" + (n === 1 ? "" : "s") : "Not used yet"}</td>
                <td className={TD + " whitespace-nowrap text-right"}>{n ? <span className="text-xs text-gray-400">in use</span> : <AskDelete what="this category" onDelete={() => remove(c)} />}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* One application                                                      */
/* ------------------------------------------------------------------ */
function Editor({ app, data, setData, makeId, userName, today, onBack }) {
  const programs = Array.isArray(data.programs) ? data.programs : [];
  const program = programs.find(function (p) { return p.id === app.programId; }) || null;
  const calc = useMemo(function () { return calcBudget(app, program, data); }, [app, program, data]);
  const cats = calc.lines.cost;
  const personLines = calc.lines.person;
  const checks = useMemo(function () { return checkBudget(app, program, calc, data, today); }, [app, program, calc, data, today]);
  const N = calc.years.length;
  const members = (data.people || []).filter(function (p) { return p && p.active !== false; }).sort(byLastName);
  const certs = Array.isArray(data.certificates) ? data.certificates : [];
  const [pick, setPick] = useState("");
  const [step, setStep] = useState("details");
  const [openRow, setOpenRow] = useState({});
  const [pkgFiles, setPkgFiles] = useState({}); // documents added for the package: kept only while this application is open
  const [addFor, setAddFor] = useState(null);   // cost line that is getting a brand new category
  const [newCat, setNewCat] = useState("");
  function confirmNewCat(costId) {
    const name = newCat.trim();
    if (!name) return;
    const exists = cats.find(function (k) { return k.toLowerCase() === name.toLowerCase(); });
    const use = exists || name;
    setData(function (prev) {
      const next = Object.assign({}, prev);
      if (!exists) next.budgetCats = budgetCats(prev).concat([name]);
      next.applications = (prev.applications || []).map(function (a) {
        return a.id === app.id ? Object.assign({}, a, { costs: (a.costs || []).map(function (r) { return r.id === costId ? Object.assign({}, r, { category: use }) : r; }) }) : a;
      });
      return next;
    });
    setAddFor(null); setNewCat("");
  }

  function upd(patch) {
    setData(function (prev) {
      const next = Object.assign({}, prev);
      next.applications = (prev.applications || []).map(function (a) { return a.id === app.id ? Object.assign({}, a, typeof patch === "function" ? patch(a) : patch) : a; });
      return next;
    });
  }
  const updRow = function (key, id, patch) { upd(function (a) { return { [key]: (a[key] || []).map(function (r) { return r.id === id ? Object.assign({}, r, patch) : r; }) }; }); };
  const delRow = function (key, id) { upd(function (a) { return { [key]: (a[key] || []).filter(function (r) { return r.id !== id; }) }; }); };

  function addMember() {
    const m = members.find(function (x) { return x.id === pick; });
    if (!m) return;
    const student = ["PhD Student", "MSc Student", "Undergraduate"].indexOf(m.role) >= 0;
    upd(function (a) {
      return { people: (a.people || []).concat([{ id: makeId(), personId: m.id, label: m.name, role: m.role || "", monthly: +m.baseMonthly || 0, benefits: !!m.benefits && !student, benefitsRate: +m.benefitsRate || 0.21, pct: 100, fromYear: 1, toYear: N }]) };
    });
    setPick("");
  }
  // Someone who is not in Lab Members yet: a postdoc to be hired, a student to be recruited, and so on.
  // The monthly amount starts at the middle value for that role among current lab members, and can be changed.
  function addHire(key) {
    const t = HIRE_TYPES.find(function (x) { return x.key === key; });
    if (!t) return;
    upd(function (a) { return { people: (a.people || []).concat([{ id: makeId(), personId: "", label: t.name, role: t.role, monthly: typicalMonthly(t.role, members), benefits: t.benefits, benefitsRate: 0.21, pct: 100, fromYear: 1, toYear: N }]) }; });
  }
  function addCost() {
    upd(function (a) { return { costs: (a.costs || []).concat([{ id: makeId(), category: cats[0] || "Other", description: "", amounts: calc.years.map(function () { return ""; }) }]) }; });
  }
  function saveFile(bytes, type, name) {
    const blob = new Blob([bytes], { type: type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  const fileTitle = (app.title || "Untitled application").replace(/[\\/:*?"<>|]+/g, " ").slice(0, 80);
  function download() {
    saveFile(buildBudgetWorkbook(app, program, calc, checks, { date: today, by: userName || "" }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Budget - " + fileTitle + ".xlsx");
  }
  function downloadWord() {
    saveFile(buildJustificationDocx(app, program, calc, { date: today, by: userName || "" }), "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Budget justification - " + fileTitle + ".docx");
  }
  const bad = checks.filter(function (c) { return c.level === "bad"; }).length;
  const stepAt = Math.max(0, STEPS.findIndex(function (s) { return s[0] === step; }));
  const stepNote = { people: calc.people.length || "", costs: calc.costs.length || "" };
  const period = calc.years.length && calc.years[0].from ? calc.years[0].from + " to " + calc.years[N - 1].to : (app.months ? app.months + " months" : "");
  const statusLabel = (STATUSES.find(function (s) { return s[0] === (app.status || "draft"); }) || STATUSES[0])[1];
  const yearHead = calc.years.map(function (y) { return <th key={y.index} className={TH_R}>{y.label}{y.months < 12 ? " (" + y.months + " mo)" : ""}</th>; });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <button className={btn2} onClick={onBack}>← All applications</button>
        <span className="text-xs text-gray-500">Planned applications never change real grant balances. Changes save on their own.</span>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg px-4 py-3 flex items-end justify-between gap-x-8 gap-y-2 flex-wrap" data-app-summary>
        <div className="min-w-0">
          <div className="text-base font-semibold text-gray-900 truncate">{app.title || "Untitled application"}</div>
          <div className="text-xs text-gray-600">{program ? program.name : "No funding program chosen"}{period ? " · " + period : ""}{" · " + statusLabel}</div>
        </div>
        <div className="flex items-end gap-6 flex-wrap">
          <Sum label="People" value={dollars(calc.sums.personnel)} />
          <Sum label="Other costs" value={dollars(calc.sums.other)} />
          <Sum label={"Indirect costs" + (calc.rate ? " (" + pctText(calc.rate) + ")" : "")} value={dollars(calc.sums.indirect)} />
          <Sum label="Total request" value={dollars(calc.sums.total)} strong />
        </div>
      </div>

      <div className="flex items-center gap-1 flex-wrap" role="tablist" aria-label="Steps of this application">
        {STEPS.map(function (s, i) {
          const on = s[0] === step;
          return (
            <button key={s[0]} role="tab" aria-selected={on} onClick={() => setStep(s[0])}
              className={"px-3 py-1.5 text-sm rounded-md border " + (on ? "bg-blue-700 border-blue-700 text-white font-medium" : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50")}>
              <span className={on ? "text-blue-100" : "text-gray-500"}>{i + 1}</span> {s[1]}{stepNote[s[0]] ? <span className={on ? "text-blue-100" : "text-gray-500"}> ({stepNote[s[0]]})</span> : ""}
              {s[0] === "budget" && bad > 0 && <span className={"ml-1.5 text-xs rounded-full px-1.5 py-0.5 " + (on ? "bg-white text-red-700" : "bg-red-100 text-red-700")}>{bad} over a limit</span>}
            </button>
          );
        })}
      </div>

      {step === "details" && <div className="bg-white border border-gray-200 rounded-lg p-4">
        <div className={CARD_TITLE + " mb-3"}>Details</div>
        <div className="grid gap-3 md:grid-cols-4">
          <label className={lab + " md:col-span-2"}>Title<input className={inp} value={app.title || ""} placeholder="Project title" onChange={(e) => upd({ title: e.target.value })} /></label>
          <label className={lab}>Funding program
            <select className={inp} value={app.programId || ""} onChange={(e) => upd({ programId: e.target.value })}>
              <option value="">Choose...</option>{programs.map(function (p) { return <option key={p.id} value={p.id}>{p.name}</option>; })}
            </select>
          </label>
          <label className={lab}>Status
            <select className={inp} value={app.status || "draft"} onChange={(e) => upd({ status: e.target.value })}>{STATUSES.map(function (s) { return <option key={s[0]} value={s[0]}>{s[1]}</option>; })}</select>
          </label>
          <label className={lab}>Start month<input type="month" className={inp} value={app.start || ""} onChange={(e) => upd({ start: e.target.value })} /></label>
          <label className={lab}>Length (months)<input type="number" min="1" className={inp} value={app.months} onChange={(e) => upd({ months: e.target.value })} /></label>
          <label className={lab}>Sponsor deadline<input type="date" className={inp} value={app.deadline || ""} onChange={(e) => upd({ deadline: e.target.value })} /></label>
          <label className={lab}>Annual salary increase (%)<input type="number" step="0.5" className={inp} value={app.increase} onChange={(e) => upd({ increase: e.target.value })} /></label>
        </div>
        <label className={lab + " block mt-3"}>Notes<textarea rows={2} className={inp} value={app.notes || ""} onChange={(e) => upd({ notes: e.target.value })} /></label>
        {programs.length === 0 && <div className="mt-3"><Note level="warn">There are no funding programs yet. Add them under Funding programs so the rules can be applied.</Note></div>}
      </div>}

      {step === "people" && <div className="bg-white border border-gray-200 rounded-lg p-4">
        <div className={CARD_TITLE + " mb-1"}>People</div>
        <Help>Pick from Lab Members, or add someone to be hired: a postdoc, a graduate student, an undergraduate or staff. The monthly amount is copied in when you add a person (for someone to be hired, the typical amount for that role in the lab), and you can change it here without changing Lab Members. Everyone listed here is also counted in the trainee boxes of the RPIF.</Help>
        <div className="flex items-center gap-2 flex-wrap mb-3">
          <select aria-label="Choose a lab member" className={inp + " max-w-xs"} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Choose a lab member...</option>
            {members.map(function (m) { return <option key={m.id} value={m.id}>{m.name} ({m.role})</option>; })}
          </select>
          <button className={btn} onClick={addMember} disabled={!pick} style={!pick ? { opacity: 0.5 } : {}}>Add</button>
          <select aria-label="Add someone to be hired" className={inp + " max-w-[230px]"} value="" onChange={(e) => addHire(e.target.value)}>
            <option value="">Add someone to be hired...</option>
            {HIRE_TYPES.map(function (t) { return <option key={t.key} value={t.key}>{t.label}</option>; })}
          </select>
        </div>
        {calc.people.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr><th className={TH}>Name</th>{personLines.length > 1 && <th className={TH}>Budget line</th>}<th className={TH_R}>Monthly</th><th className={TH_R}>Effort %</th><th className={TH}>Years</th><th className={TH_R}>Total</th><th className={TH}></th></tr></thead>
              <tbody>
                {calc.people.map(function (p) {
                  const isOpen = !!openRow[p.id];
                  const benText = p.benefits ? "+ " + pctText(p.benefitsRate) + " benefits" : "no benefits";
                  return [
                    <tr key={p.id}>
                      <td className={TD}>
                        <div className="flex items-start gap-1">
                          <button aria-expanded={isOpen} aria-label={(isOpen ? "Hide" : "Show") + " role, benefits and yearly amounts for " + (p.label || "this person")} title="Role, benefits and amounts by year" onClick={() => setOpenRow(function (o) { return Object.assign({}, o, { [p.id]: !o[p.id] }); })} className="px-1.5 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded-md">{isOpen ? "▾" : "▸"}</button>
                          <div className="flex-1">
                            <input aria-label="Name" className={inp + " min-w-[170px]"} value={p.label || ""} onChange={(e) => updRow("people", p.id, { label: e.target.value })} />
                            <div className="text-xs text-gray-600 mt-0.5">{p.role || "No role"}{!p.personId ? " · to be hired" : ""}</div>
                          </div>
                        </div>
                      </td>
                      {personLines.length > 1 && <td className={TD}><select aria-label="Budget line" className={inp + " min-w-[130px]"} value={p.line} onChange={(e) => updRow("people", p.id, { line: e.target.value })}>{personLines.map(function (l) { return <option key={l}>{l}</option>; })}</select></td>}
                      <td className={TD}><input aria-label="Monthly amount" type="number" className={inb + " w-24 text-right ml-auto block"} value={p.monthly} onChange={(e) => updRow("people", p.id, { monthly: e.target.value })} /><div className="text-xs text-gray-600 text-right mt-0.5">{benText}</div></td>
                      <td className={TD}><input aria-label="Effort percent" type="number" className={inb + " w-16 text-right ml-auto block"} value={p.pct} onChange={(e) => updRow("people", p.id, { pct: e.target.value })} /></td>
                      <td className={TD + " whitespace-nowrap text-xs"}>
                        <input aria-label="From year" type="number" min="1" max={N} className={inb + " w-12 inline-block"} value={p.fromYear} onChange={(e) => updRow("people", p.id, { fromYear: e.target.value })} /> to <input aria-label="To year" type="number" min="1" max={N} className={inb + " w-12 inline-block"} value={p.toYear} onChange={(e) => updRow("people", p.id, { toYear: e.target.value })} />
                      </td>
                      <td className={TD_R + " font-medium"}>{dollars(p.total)}</td>
                      <td className={TD + " whitespace-nowrap"}><AskDelete what="this person from the application" onDelete={() => delRow("people", p.id)} /></td>
                    </tr>,
                    isOpen && <tr key={p.id + "-more"} className="bg-gray-50">
                      <td className={TD} colSpan={personLines.length > 1 ? 7 : 6}>
                        <div className="flex items-end gap-x-6 gap-y-2 flex-wrap pl-8">
                          <label className={lab}>Role<input className={inp + " min-w-[150px]"} value={p.role || ""} onChange={(e) => updRow("people", p.id, { role: e.target.value })} /></label>
                          <label className="inline-flex items-center gap-1.5 text-sm text-gray-800 pb-1"><input type="checkbox" checked={!!p.benefits} onChange={(e) => updRow("people", p.id, { benefits: e.target.checked })} />Benefits</label>
                          {p.benefits && <label className={lab}>Benefits rate (%)<input type="number" className={inb + " w-20 block"} value={Math.round((parseFloat(p.benefitsRate) || 0) * 10000) / 100} onChange={(e) => updRow("people", p.id, { benefitsRate: (parseFloat(e.target.value) || 0) / 100 })} /></label>}
                          {calc.years.map(function (y, i) { return <div key={y.index} className="text-right"><div className="text-xs text-gray-600">{y.label}</div><div className="text-sm tabular-nums text-gray-800 pb-1">{p.byYear[i] ? dollars(p.byYear[i]) : "none"}</div></div>; })}
                        </div>
                      </td>
                    </tr>,
                  ];
                })}
              </tbody>
            </table>
          </div>
        )}
        {calc.people.length === 0 && <div className="text-sm text-gray-600">No one on this application yet.</div>}
      </div>}

      {step === "costs" && <div className="bg-white border border-gray-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-1">
          <div className={CARD_TITLE}>Other costs</div>
          <button className={btn} onClick={addCost}>+ Add cost</button>
        </div>
        <p className="text-xs text-gray-500 mb-2">{calc.lines.ownCost
          ? "Each cost goes on one of the budget lines of " + (program ? program.name : "the program") + ": " + cats.join(", ") + ". The lines are set on the program's card."
          : "Each cost goes on a budget category, by year. This program has no lines of its own, so the lab's general categories are used. Choose \"+ Add a category\" in the list to make a new one."}</p>
        {calc.costs.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr><th className={TH}>Budget line</th><th className={TH}>Description</th>{yearHead}<th className={TH_R}>Total</th><th className={TH}></th></tr></thead>
              <tbody>
                {calc.costs.map(function (c) {
                  const notOk = program && (program.ineligibleCats || []).indexOf(c.category) >= 0;
                  return (
                    <tr key={c.id}>
                      <td className={TD}>
                        {addFor === c.id ? (
                          <span className="flex items-center gap-1">
                            <input autoFocus className={inp + " min-w-[130px]"} placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") confirmNewCat(c.id); }} />
                            <button className={btnS} onClick={() => confirmNewCat(c.id)}>Add</button>
                            <button className="text-xs text-gray-500 underline" onClick={() => { setAddFor(null); setNewCat(""); }}>Cancel</button>
                          </span>
                        ) : (
                          <select aria-label="Budget line" className={inp + " min-w-[170px]" + (notOk ? " border-red-400" : "")} value={c.category}
                            onChange={(e) => { if (e.target.value === "__add__") { setAddFor(c.id); setNewCat(""); } else updRow("costs", c.id, { category: e.target.value }); }}>
                            {(cats.indexOf(c.category) < 0 && c.category ? [c.category] : []).concat(cats).map(function (k) { return <option key={k}>{k}</option>; })}
                            {!calc.lines.ownCost && <option value="__add__">+ Add a category...</option>}
                          </select>
                        )}
                        {notOk && <div className="text-[11px] text-red-600">not eligible on this program</div>}
                        {calc.lines.ownCost && cats.indexOf(c.category) < 0 && <div className="text-[11px] text-red-600">not a line on this program: pick one from the list</div>}
                      </td>
                      <td className={TD}><textarea aria-label="Description" rows={Math.max(1, Math.ceil(((c.description || "").length || 1) / 34))} className={inp + " min-w-[240px] resize-y leading-snug"} value={c.description || ""} onChange={(e) => updRow("costs", c.id, { description: e.target.value })} /></td>
                      {calc.years.map(function (y) {
                        return <td key={y.index} className={TD}><input aria-label={y.label + " amount"} type="number" className={inb + " w-24 text-right ml-auto block"} value={(c.amounts || [])[y.index] === undefined ? "" : c.amounts[y.index]}
                          onChange={(e) => { const a = (c.amounts || []).slice(); while (a.length < N) a.push(""); a[y.index] = e.target.value; updRow("costs", c.id, { amounts: a }); }} /></td>;
                      })}
                      <td className={TD_R + " font-medium"}>{dollars(c.total)}</td>
                      <td className={TD + " whitespace-nowrap"}><AskDelete what="this cost line" onDelete={() => delRow("costs", c.id)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {calc.costs.length === 0 && <div className="text-sm text-gray-600">No other costs yet.</div>}
      </div>}

      {step === "budget" && <div className="bg-white border border-gray-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
          <div className={CARD_TITLE}>Budget</div>
          <div className="flex gap-2 flex-wrap">
            <button className={btn} onClick={download}>Download budget (Excel)</button>
          </div>
        </div>
        <table className="w-full">
          <thead><tr><th className={TH}></th>{yearHead}<th className={TH_R}>Total</th>{calc.form.roundTo > 0 && <th className={TH_R}>Sponsor form</th>}</tr></thead>
          <tbody>
            {calc.rows.map(function (r) {
              return (
                <tr key={r.kind + r.name}>
                  <td className={TD + (r.offList && calc.lines.ownCost ? " text-red-600" : "")}>{r.name}{r.offList && calc.lines.ownCost ? " (not a line on this program)" : ""}</td>
                  {r.byYear.map(function (v, i) { return <td key={i} className={TD_R}>{dollars(v)}</td>; })}
                  <td className={TD_R}>{dollars(r.total)}</td>
                  {calc.form.roundTo > 0 && <td className={TD_R + " font-medium"}>{dollars(r.form)}</td>}
                </tr>
              );
            })}
            <tr><td className={TD + " font-semibold"}>Total direct costs</td>{calc.direct.map(function (v, i) { return <td key={i} className={TD_R + " font-semibold"}>{dollars(v)}</td>; })}<td className={TD_R + " font-semibold"}>{dollars(calc.sums.direct)}</td>{calc.form.roundTo > 0 && <td className={TD_R + " font-semibold"}>{dollars(calc.form.direct)}</td>}</tr>
            <tr><td className={TD}>Indirect costs{calc.rate ? " (" + pctText(calc.rate) + ")" : ""}</td>{calc.indirect.map(function (v, i) { return <td key={i} className={TD_R}>{dollars(v)}</td>; })}<td className={TD_R}>{dollars(calc.sums.indirect)}</td>{calc.form.roundTo > 0 && <td className={TD_R}>{dollars(calc.form.indirect)}</td>}</tr>
            <tr><td className={TD + " font-semibold"}>Total request</td>{calc.total.map(function (v, i) { return <td key={i} className={TD_R + " font-semibold"}>{dollars(v)}</td>; })}<td className={TD_R + " font-semibold"}>{dollars(calc.sums.total)}</td>{calc.form.roundTo > 0 && <td className={TD_R + " font-semibold"}>{dollars(calc.form.total)}</td>}</tr>
          </tbody>
        </table>
        <Help>The Excel file has the same numbers with live formulas, one row per budget line.{calc.form.roundTo > 0 ? " The Sponsor form column is each line as a total for the whole term, rounded to " + dollars(calc.form.roundTo) + "." : ""}</Help>
      </div>}

      {step === "budget" && <div className="bg-white border border-gray-200 rounded-lg p-4 space-y-2">
        <div className={CARD_TITLE}>Rules and checks{bad ? <span className="text-red-600 text-sm font-normal"> · {bad} over a limit</span> : ""}</div>
        {program && (
          <div className="text-xs text-gray-600">
            <span className="font-medium">{program.name}:</span> {program.rules || "No notes on this card."}
            {program.sourceUrl && <span> <a className="text-blue-700 underline" href={program.sourceUrl} target="_blank" rel="noreferrer">Source</a></span>}
          </div>
        )}
        {checks.map(function (c, i) { return <Note key={i} level={c.level}>{c.text}</Note>; })}
      </div>}

      {step === "budget" && <Justification app={app} program={program} calc={calc} upd={upd} onWord={downloadWord} />}

      {step === "rpif" && <div className="bg-white border border-gray-200 rounded-lg p-4">
        <div className={CARD_TITLE + " mb-1"}>Certificates for this project</div>
        <Help>Tick the ones this project needs. They come from the Certificates list in Settings and will fill the RPIF.</Help>
        {certs.length === 0 ? <div className="text-sm text-gray-500">No certificates in Settings yet.</div> : (
          <div className="space-y-1">
            {certs.map(function (c) {
              const on = (app.certIds || []).indexOf(c.id) >= 0;
              const st = certState(c.expires, today);
              return (
                <label key={c.id} className="flex items-center gap-2 text-sm text-gray-800">
                  <input type="checkbox" checked={on} onChange={(e) => upd(function (a) { const cur = a.certIds || []; return { certIds: e.target.checked ? cur.concat([c.id]) : cur.filter(function (x) { return x !== c.id; }) }; })} />
                  <span>{certTypeLabel(c.type)} {c.number}{c.title ? ", " + c.title : ""}</span>
                  {st && <span className={"text-xs " + (st === "expired" ? "text-red-600" : "text-amber-700")}>{st === "expired" ? "expired " + c.expires : "expires " + c.expires}</span>}
                </label>
              );
            })}
          </div>
        )}
      </div>}

      {step === "rpif" && <RpifBuilder app={app} program={program} calc={calc} data={data} today={today} upd={upd} updRow={updRow} saveFile={saveFile} fileTitle={fileTitle} />}

      {step === "package" && <PackageBuilder app={app} program={program} calc={calc} data={data} today={today} userName={userName} upd={upd} saveFile={saveFile} fileTitle={fileTitle} files={pkgFiles} setFiles={setPkgFiles} />}

      <div className="flex items-center justify-between">
        {stepAt > 0 ? <button className={btn2} onClick={() => setStep(STEPS[stepAt - 1][0])}>← {STEPS[stepAt - 1][1]}</button> : <span />}
        {stepAt < STEPS.length - 1 ? <button className={btn} onClick={() => setStep(STEPS[stepAt + 1][0])}>Next: {STEPS[stepAt + 1][1]} →</button> : <span />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */
export default function Applications({ data, setData, makeId, userName }) {
  const today = localToday();
  const [view, setView] = useState("apps");
  const [openId, setOpenId] = useState(null);
  const apps = Array.isArray(data.applications) ? data.applications : [];
  const programs = Array.isArray(data.programs) ? data.programs : [];
  const open = apps.find(function (a) { return a.id === openId; }) || null;

  function addApp() {
    const a = blankApplication(makeId, today);
    setData(function (prev) { const next = Object.assign({}, prev); next.applications = (Array.isArray(prev.applications) ? prev.applications : []).concat([a]); return next; });
    setOpenId(a.id);
  }
  function removeApp(id) { setData(function (prev) { const next = Object.assign({}, prev); next.applications = (prev.applications || []).filter(function (a) { return a.id !== id; }); return next; }); }
  function copyApp(a) {
    const c = JSON.parse(JSON.stringify(a));
    c.id = makeId(); c.title = (a.title || "Untitled application") + " (copy)"; c.status = "draft"; c.createdAt = today;
    (c.people || []).forEach(function (p) { p.id = makeId(); }); (c.costs || []).forEach(function (x) { x.id = makeId(); });
    setData(function (prev) { const next = Object.assign({}, prev); next.applications = (prev.applications || []).concat([c]); return next; });
  }

  const tabBtn = function (k, label) {
    return <button onClick={() => { setView(k); setOpenId(null); }} className={"px-3 py-1.5 text-sm rounded-md " + (view === k ? "bg-blue-700 text-white" : "bg-white border border-gray-300 text-gray-700 hover:bg-gray-50")}>{label}</button>;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">{tabBtn("apps", "Applications")}{tabBtn("programs", "Funding programs" + (programs.length ? " (" + programs.length + ")" : ""))}{tabBtn("cats", "Budget categories")}</div>

      {view === "programs" && <Programs data={data} setData={setData} makeId={makeId} today={today} />}

      {view === "cats" && <Categories data={data} setData={setData} />}

      {view === "apps" && open && <Editor app={open} data={data} setData={setData} makeId={makeId} userName={userName} today={today} onBack={() => setOpenId(null)} />}

      {view === "apps" && !open && (
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-1">
            <div className={CARD_TITLE}>Grant applications</div>
            <button className={btn} onClick={addApp}>+ New application</button>
          </div>
          <Help>Plan a grant before you apply: pick the program, the people and the costs, and download the budget. Nothing here changes real grant balances.</Help>
          {apps.length === 0 ? (
            <div className="text-sm text-gray-500">No applications yet.</div>
          ) : (
            <table className="w-full">
              <thead><tr><th className={TH}>Title</th><th className={TH}>Program</th><th className={TH}>Status</th><th className={TH}>Period</th><th className={TH_R}>Total request</th><th className={TH}></th></tr></thead>
              <tbody>
                {apps.map(function (a) {
                  const prog = programs.find(function (p) { return p.id === a.programId; }) || null;
                  const c = calcBudget(a, prog, data);
                  const ys = yearsOf(a);
                  const st = STATUSES.find(function (s) { return s[0] === a.status; });
                  return (
                    <tr key={a.id}>
                      <td className={TD}><button className="text-blue-700 font-medium text-left hover:underline" onClick={() => setOpenId(a.id)}>{a.title || "Untitled application"}</button></td>
                      <td className={TD}>{prog ? prog.name : <span className="text-gray-400">Not chosen</span>}</td>
                      <td className={TD}>{st ? st[1] : "Draft"}</td>
                      <td className={TD + " whitespace-nowrap"}>{ys.length && ys[0].from ? ys[0].from + " to " + ys[ys.length - 1].to : (a.months || 0) + " months"}</td>
                      <td className={TD_R + " font-medium"}>{dollars(c.sums.total)}</td>
                      <td className={TD + " whitespace-nowrap text-right"}>
                        <button className={btnS + " mr-1"} onClick={() => setOpenId(a.id)}>Open</button>
                        <button className={btnS + " mr-1"} onClick={() => copyApp(a)}>Copy</button>
                        <AskDelete what="this application" onDelete={() => removeApp(a.id)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
