/**
 * Lab GMS — RPIF details and certificates
 * components/RpifSettings.jsx
 *
 * Shown on the Settings tab. Holds the facts that every application reuses:
 * the Principal Investigator's details for the RPIF, and the lab's current
 * ethics, animal care and biosafety certificates.
 */
import { useState } from "react";
import { localToday, TH, TD, CARD_TITLE, Help } from "./ui";

const inp = "border border-gray-300 rounded-md px-2 py-1 text-sm bg-white w-full";
const lab = "text-xs text-gray-600";

export const CERT_TYPES = [["human", "Human ethics"], ["animal", "Animal care"], ["biosafety", "Biosafety"]];
export function certTypeLabel(t) { const f = CERT_TYPES.find(function (c) { return c[0] === t; }); return f ? f[1] : "Other"; }

/** "expired", "soon" (within 90 days) or "" for a certificate's expiry date. */
export function certState(expires, today) {
  if (!expires) return "";
  if (expires < today) return "expired";
  const d = (new Date(expires + "T00:00:00Z") - new Date(today + "T00:00:00Z")) / 86400000;
  return d <= 90 ? "soon" : "";
}

const PROFILE_FIELDS = [
  ["name", "Name"], ["faculty", "Faculty"], ["department", "Department"], ["division", "Division (leave empty if none)"],
  ["tel", "Phone"], ["email", "Email"], ["rank", "Academic rank"], ["setupUnit", "Where grants are set up (for example FoM/SBME)"],
  ["rooms", "Building and room used for research"],
];

function AskDelete({ onDelete }) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button title="More: delete this certificate" aria-label="Delete this certificate" onClick={() => setAsk(true)} className="px-2 py-1 text-sm leading-none text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md">⋯</button>;
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <span className="text-gray-600">Delete?</span>
      <button onClick={() => { setAsk(false); onDelete(); }} className="px-2 py-1 rounded-md bg-red-600 text-white hover:bg-red-700">Yes</button>
      <button onClick={() => setAsk(false)} className="px-2 py-1 rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200">No</button>
    </span>
  );
}

export default function RpifSettings({ data, setData, makeId }) {
  const today = localToday();
  const profile = (data.rpifProfile && typeof data.rpifProfile === "object") ? data.rpifProfile : {};
  const certs = Array.isArray(data.certificates) ? data.certificates : [];

  function setProfile(key, value) {
    setData(function (prev) { const next = Object.assign({}, prev); next.rpifProfile = Object.assign({}, prev.rpifProfile || {}, { [key]: value }); return next; });
  }
  function setCert(id, patch) {
    setData(function (prev) {
      const next = Object.assign({}, prev);
      next.certificates = (Array.isArray(prev.certificates) ? prev.certificates : []).map(function (c) { return c.id === id ? Object.assign({}, c, patch) : c; });
      return next;
    });
  }
  function addCert(seed) {
    setData(function (prev) {
      const next = Object.assign({}, prev);
      next.certificates = (Array.isArray(prev.certificates) ? prev.certificates : []).concat([Object.assign({ id: makeId(), type: "biosafety", number: "", title: "", expires: "" }, seed || {})]);
      return next;
    });
  }
  function removeCert(id) {
    setData(function (prev) { const next = Object.assign({}, prev); next.certificates = (prev.certificates || []).filter(function (c) { return c.id !== id; }); return next; });
  }

  // Certificate numbers printed on RPBs on file that are not in the list yet.
  const known = {};
  certs.forEach(function (c) { if (c.number) known[String(c.number).trim().toUpperCase()] = true; });
  const found = {};
  (data.grants || []).forEach(function (g) {
    const r = g && g.rpb && g.rpb.reviews;
    if (!r) return;
    ["human", "animal", "biosafety"].forEach(function (k) {
      const v = r[k];
      if (!v || !v.required || !v.certificate) return;
      String(v.certificate).split(/[,;\s]+/).forEach(function (n) {
        const key = n.trim().toUpperCase();
        if (key && !known[key] && !found[key]) found[key] = { type: k, number: n.trim(), expires: v.expires || "", from: g.code };
      });
    });
  });
  const suggestions = Object.keys(found).map(function (k) { return found[k]; });

  return (
    <div className="space-y-4 mt-4">
      <div className="bg-white border border-gray-200 rounded-lg p-4">
        <div className={CARD_TITLE}>Principal Investigator details for the RPIF</div>
        <Help>Entered once and reused on every Research Project Information Form. Changes save on their own.</Help>
        <div className="grid gap-3 md:grid-cols-3">
          {PROFILE_FIELDS.map(function (f) {
            return <label key={f[0]} className={lab}>{f[1]}<input className={inp} value={profile[f[0]] || ""} onChange={(e) => setProfile(f[0], e.target.value)} /></label>;
          })}
          <label className={lab}>Term position
            <select className={inp} value={profile.termPosition || "No"} onChange={(e) => setProfile("termPosition", e.target.value)}><option>No</option><option>Yes</option></select>
          </label>
          <label className={lab}>Resource implications for
            <select className={inp} value={profile.resourceBox || "Dept or School"} onChange={(e) => setProfile("resourceBox", e.target.value)}>
              <option>Dept or School</option><option>Centre</option><option>Dept/School &amp; Centre</option><option>To be confirmed</option>
            </select>
          </label>
          <label className={lab}>Community-based research
            <select className={inp} value={profile.communityBased || "No"} onChange={(e) => setProfile("communityBased", e.target.value)}><option>No</option><option>Yes</option></select>
          </label>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-1">
          <div className={CARD_TITLE}>Certificates</div>
          <button onClick={() => addCert()} className="font-medium rounded-md px-4 py-2 text-sm bg-blue-700 text-white hover:bg-blue-800">+ Add certificate</button>
        </div>
        <Help>The lab's current ethics, animal care and biosafety certificates. Applications pick from this list, and the RPIF is filled from it.</Help>
        {certs.length === 0 ? (
          <div className="text-sm text-gray-500">No certificates yet.</div>
        ) : (
          <table className="w-full">
            <thead><tr><th className={TH}>Type</th><th className={TH}>Number</th><th className={TH}>Short title</th><th className={TH}>Expires</th><th className={TH}></th><th className={TH}></th></tr></thead>
            <tbody>
              {certs.map(function (c) {
                const st = certState(c.expires, today);
                return (
                  <tr key={c.id}>
                    <td className={TD}><select aria-label="Certificate type" className={inp} value={c.type || "biosafety"} onChange={(e) => setCert(c.id, { type: e.target.value })}>{CERT_TYPES.map(function (t) { return <option key={t[0]} value={t[0]}>{t[1]}</option>; })}</select></td>
                    <td className={TD}><input aria-label="Certificate number" className={inp} value={c.number || ""} placeholder="for example B25-0127" onChange={(e) => setCert(c.id, { number: e.target.value })} /></td>
                    <td className={TD}><input aria-label="Certificate title" className={inp} value={c.title || ""} onChange={(e) => setCert(c.id, { title: e.target.value })} /></td>
                    <td className={TD}><input aria-label="Expiry date" type="date" className={inp} value={c.expires || ""} onChange={(e) => setCert(c.id, { expires: e.target.value })} /></td>
                    <td className={TD + " whitespace-nowrap text-xs " + (st === "expired" ? "text-red-600 font-medium" : st === "soon" ? "text-amber-700 font-medium" : "text-gray-400")}>
                      {st === "expired" ? "Expired" : st === "soon" ? "Expires within 90 days" : c.expires ? "Current" : "No expiry entered"}
                    </td>
                    <td className={TD + " whitespace-nowrap"}><AskDelete onDelete={() => removeCert(c.id)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {suggestions.length > 0 && (
          <div className="mt-3 border border-blue-200 bg-blue-50 rounded-md px-3 py-2 text-sm text-blue-800">
            <div className="font-medium mb-1">Found on RPBs on file, not in this list</div>
            {suggestions.map(function (s) {
              return (
                <div key={s.number} className="flex items-center gap-3 py-0.5">
                  <span>{certTypeLabel(s.type)} {s.number}{s.expires ? ", printed expiry " + s.expires : ""} <span className="text-blue-600">(from {s.from})</span></span>
                  <button onClick={() => addCert({ type: s.type, number: s.number, expires: s.expires })} className="text-xs underline">Add</button>
                </div>
              );
            })}
            <div className="text-xs text-blue-700 mt-1">The printed expiry may be out of date. Check it after adding.</div>
          </div>
        )}
      </div>
    </div>
  );
}
