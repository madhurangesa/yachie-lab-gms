/**
 * Lab GMS — budget justification wording
 * components/Justification.jsx
 *
 * The wording that goes in the Word justification, one part per heading.
 * Each part starts as a draft written from the budget. It can be edited here;
 * the edited text is saved with the application and used in the Word file
 * and in the submission package. Headings stay automatic, since they carry the amounts.
 */
import { useMemo, useState } from "react";
import { CARD_TITLE, Help } from "./ui";
import { justificationSections } from "../lib/budget-docx";

const btnS = "font-medium rounded-md px-3 py-1 text-xs bg-gray-100 text-gray-700 hover:bg-gray-200";

export default function Justification({ app, program, calc, upd, onWord }) {
  const sections = useMemo(function () { return justificationSections(app, program, calc, {}).filter(function (s) { return s.key !== "head"; }); }, [app, program, calc]);
  const [open, setOpen] = useState(null);
  const own = app.justification || {};
  const edited = sections.filter(function (s) { return own[s.key] && typeof own[s.key].text === "string"; }).length;

  function setText(sec, text) {
    upd(function (a) { return { justification: Object.assign({}, a.justification || {}, { [sec.key]: { text: text, from: sec.draft } }) }; });
  }
  function reset(sec) {
    upd(function (a) { const j = Object.assign({}, a.justification || {}); delete j[sec.key]; return { justification: j }; });
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4" data-justification>
      <div className="flex items-center justify-between mb-1 flex-wrap gap-2">
        <div className={CARD_TITLE}>Budget justification{edited ? <span className="text-sm font-normal text-gray-600"> · {edited} part{edited === 1 ? "" : "s"} edited</span> : ""}</div>
        {onWord && <button className="font-medium rounded-md px-4 py-2 text-sm bg-gray-100 text-gray-700 hover:bg-gray-200" onClick={onWord}>Download justification (Word)</button>}
      </div>
      <Help>This is the wording that goes in the Word file and in the submission package. Each part starts as a draft written from the budget, and the draft follows the budget as it changes. Once you edit a part, your text is kept as it is and no longer follows the budget, so this card tells you when the numbers behind it have changed. Headings are written by the system because they carry the amounts.</Help>
      <div className="divide-y divide-gray-100">
        {sections.map(function (sec) {
          const mine = own[sec.key] && typeof own[sec.key].text === "string" ? own[sec.key] : null;
          const stale = mine && mine.from !== sec.draft;
          const isOpen = open === sec.key;
          const text = mine ? mine.text : sec.draft;
          return (
            <div key={sec.key} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <div className={(sec.heading && sec.heading.type === "h1" ? "font-semibold" : "font-medium") + " text-sm text-gray-900"}>
                  {sec.label}
                  {mine && <span className="ml-2 text-xs font-normal text-gray-600">edited</span>}
                </div>
                <div className="flex items-center gap-2 whitespace-nowrap">
                  {mine && <button className="text-xs text-blue-700 underline" onClick={() => reset(sec)}>Back to the draft wording</button>}
                  <button className={btnS} aria-expanded={isOpen} aria-label={(isOpen ? "Close" : "Edit") + " wording for " + sec.label} onClick={() => setOpen(isOpen ? null : sec.key)}>{isOpen ? "Close" : "Edit"}</button>
                </div>
              </div>
              {stale && (
                <div role="alert" className="mt-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-1.5">
                  The budget behind this part has changed since you edited the wording. Check the amounts in your text. The draft now reads: <span className="text-gray-800">{sec.draft}</span>
                </div>
              )}
              {isOpen ? (
                <textarea aria-label={"Wording for " + sec.label} className="mt-2 border border-gray-300 rounded-md px-3 py-2 text-sm bg-white w-full leading-relaxed"
                  rows={Math.min(16, Math.max(4, Math.ceil(text.length / 110) + text.split("\n").length))}
                  value={text} onChange={(e) => setText(sec, e.target.value)} />
              ) : (
                <div className="mt-1 text-sm text-gray-700 whitespace-pre-line leading-relaxed">{text || <span className="text-gray-500">Nothing under this heading.</span>}</div>
              )}
              {isOpen && <div className="text-xs text-gray-600 mt-1">Leave a blank line between paragraphs. Changes save on their own.</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
