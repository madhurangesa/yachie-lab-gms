/**
 * Lab GMS — RPIF filler
 * lib/rpif.js
 *
 * Works out what goes in each box of UBC's Research Project Information Form
 * for a planned application, and writes it into the blank form.
 *
 * The model is the lab's Fall 2026 CIHR RPIF: the boxes filled there are
 * filled here, and the boxes left blank there stay blank. Nothing here signs
 * the form. Signatures, approvals and the Research Services block are never
 * touched.
 */

function num(v) { const n = parseFloat(v); return isNaN(n) ? 0 : n; }
function clean(v) { return String(v === undefined || v === null ? "" : v).trim(); }

/** The trainee and staff boxes in section C, in the order the form prints them. */
export const RPIF_GROUPS = [
  ["ug", "Undergraduate Students", "Undergraduate Students"],
  ["grad", "Graduate Students", "Graduate Students"],
  ["postdoc", "Post-docs", "Postdocs"],
  ["tech", "Technicians", "Technicians"],
  ["ra", "Research Associates", "Research Associates"],
  ["other", "Other", "Other"],
];
export function rpifGroupLabel(k) { const g = RPIF_GROUPS.find(function (x) { return x[0] === k; }); return g ? g[1] : "Not counted"; }

/** Which box a role is counted in, as a starting guess. It can be changed per person. */
export function guessRpifGroup(role) {
  const r = String(role || "").toLowerCase();
  if (/undergrad|co-op|coop|summer student|usra/.test(r)) return "ug";
  if (/post-?doc|fellow/.test(r)) return "postdoc";
  if (/phd|msc|m\.sc|master|doctoral|graduate|grad student|student/.test(r)) return "grad";
  if (/research associate/.test(r)) return "ra";
  if (/technician|research assistant|research staff|lab manager|staff/.test(r)) return "tech";
  return "other";
}
/** The box one person on the application is counted in: their own setting, or the guess from their role. "none" means not counted. */
export function personRpifGroup(p) {
  const g = p && p.rpifGroup;
  if (g === "none" || RPIF_GROUPS.some(function (x) { return x[0] === g; })) return g;
  return guessRpifGroup(p && p.role);
}

/** Kinds of person to be hired that can be added to an application without being in Lab Members. */
export const HIRE_TYPES = [
  { key: "postdoc", label: "Postdoc", role: "Postdoc", name: "Postdoctoral fellow, to be hired", benefits: true },
  { key: "phd", label: "PhD student", role: "PhD Student", name: "PhD student, to be recruited", benefits: false },
  { key: "msc", label: "MSc student", role: "MSc Student", name: "MSc student, to be recruited", benefits: false },
  { key: "ug", label: "Undergraduate", role: "Undergraduate", name: "Undergraduate student, to be recruited", benefits: false },
  { key: "tech", label: "Technician or research staff", role: "Research Staff", name: "Research technician, to be hired", benefits: true },
  { key: "ra", label: "Research associate", role: "Research Associate", name: "Research associate, to be hired", benefits: true },
];
/** A typical monthly amount for a role: the middle value among current lab members with that role, or 0 when there are none. */
export function typicalMonthly(role, members) {
  const v = (members || []).filter(function (m) { return m && m.role === role && num(m.baseMonthly) > 0; }).map(function (m) { return num(m.baseMonthly); }).sort(function (a, b) { return a - b; });
  if (!v.length) return 0;
  const mid = Math.floor(v.length / 2);
  return Math.round(v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2);
}

function amount(n) { return Math.round(num(n)).toLocaleString("en-CA"); }
function usDate(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? m[2] + "/" + m[3] + "/" + m[1] : ""; }

const BUDGET_ROWS = {
  government: { label: "Government", check: "Government", direct: "Direct Costs Govt", indirect: "Indirect Costs Govt", total: "Total govt" },
  nonprofit: { label: "Non-profit", check: "Nonprofit", direct: "Direct Costs NP", indirect: "Indirect Costs NP", total: "Total NP" },
  industry: { label: "Industry", check: "Industry", direct: "Direct Costs Industry", indirect: "Indirect Costs Industry", total: "Total Industry" },
  internal: { label: "UBC (internally funded)", check: "UBC Internallyfunded", direct: "", indirect: "", total: "Total internal" },
};
const CERT_BOXES = {
  human: { label: "Humans", check: "Humans", number: "CertificateApplication Number" },
  animal: { label: "Animals", check: "Animals", number: "CertificateApplication Number_ANIMALS" },
  biosafety: { label: "Biohazardous Materials", check: "Biohazardous materials", number: "Biohazardous Materials" },
};
const RANKS = ["Assistant Professor", "Associate Professor", "Professor", "Clinical Assistant Professor", "Clinical Associate Professor", "Clinical Professor", "Emerita/Emeritus Professor", "Assistant Professor of Teaching", "Associate Professor of Teaching", "Professor of Teaching", "Adjunct Professor", "Research Associate", "Postdoctoral Fellow", "Honorary Professor", "Librarian", "Other"];

/**
 * Everything the RPIF needs for one application.
 * Returns { fills, blanks, problems, counts, amounts }.
 *   fills:    [{ section, label, name, kind: "text" | "check" | "radio" | "select", value, show }]
 *   blanks:   [{ section, label, why }]   boxes left for a person
 *   problems: [{ level: "bad" | "warn", text }]
 */
export function planRpif(app, program, calc, data, today) {
  const profile = (data && data.rpifProfile) || {};
  const opts = (app && app.rpif) || {};
  const fills = [], blanks = [], problems = [];
  const text = function (section, label, name, value) { const v = clean(value); if (v) fills.push({ section: section, label: label, name: name, kind: "text", value: v, show: v }); return v; };
  const check = function (section, label, name) { fills.push({ section: section, label: label, name: name, kind: "check", value: true, show: "Ticked" }); };
  const radio = function (section, label, name, value) { fills.push({ section: section, label: label, name: name, kind: "radio", value: value, show: value }); };
  const need = function (v, what) { if (!clean(v)) problems.push({ level: "bad", text: what + " is missing. Add it under Settings, RPIF details." }); };

  // A. Principal Investigator
  need(profile.name, "The PI's name"); need(profile.faculty, "The faculty"); need(profile.department, "The department"); need(profile.email, "The PI's email");
  text("A", "Name", "Name", profile.name);
  text("A", "Faculty", "Faculty", profile.faculty);
  text("A", "Department", "Department", profile.department);
  if (clean(profile.division)) text("A", "Division", "Division", profile.division); else blanks.push({ section: "A", label: "Division", why: "No division in Settings." });
  text("A", "Telephone", "Tel", profile.tel);
  text("A", "Email", "Email", profile.email);
  const rank = RANKS.find(function (r) { return r.toLowerCase() === clean(profile.rank).toLowerCase(); });
  if (rank) fills.push({ section: "A", label: "Academic rank", name: "Academic rank", kind: "select", value: rank, show: rank });
  else if (clean(profile.rank)) problems.push({ level: "warn", text: "The academic rank \"" + clean(profile.rank) + "\" is not one of the choices on the form, so that box is left blank. The form offers: " + RANKS.slice(0, 3).join(", ") + " and others." });
  else blanks.push({ section: "A", label: "Academic rank", why: "No rank in Settings." });
  radio("A", "Term position", "TERM position", opts.term === "Yes" ? "Yes" : "No");

  // B. Project details
  if (!clean(app.title)) problems.push({ level: "bad", text: "The application has no title." });
  if (!program) problems.push({ level: "bad", text: "No funding program is chosen, so the sponsor and budget boxes cannot be filled." });
  text("B", "Title", "Title", app.title);
  text("B", "Original funding source", "Where projects funds originate", program && (program.funder || program.name));
  radio("B", "Primary funding source", "Primary Funding Source", "Same as original");
  text("B", "Funding program", "Funding program", program && (program.program || program.name));
  if (app.deadline) text("B", "Application deadline", "Application deadline_af_date", usDate(app.deadline));
  else blanks.push({ section: "B", label: "Application deadline", why: "No sponsor deadline on the application." });
  if (clean(opts.traineeName)) text("B", "Fellowship recipient name", "Student or trainee name", opts.traineeName);

  // Budget, from the final budget. A program that rounds its lines (CIHR) gets the rounded figures, the same ones that go on the sponsor's form.
  const rounded = calc && calc.form && calc.form.roundTo > 0;
  const direct = calc ? (rounded ? calc.form.direct : calc.sums.direct) : 0;
  const indirect = calc ? (rounded ? calc.form.indirect : calc.sums.indirect) : 0;
  const amounts = { direct: direct, indirect: indirect, total: direct + indirect, rounded: !!rounded };
  const row = program && BUDGET_ROWS[program.sponsorType];
  if (program && !row) problems.push({ level: "bad", text: "The program card has no sponsor type (government, non-profit, industry or UBC internal), so the budget row cannot be chosen." });
  if (row) {
    check("B", "Budget row: " + row.label, row.check);
    if (row.direct) text("B", row.label + ", direct costs", row.direct, amount(direct));
    if (row.indirect && indirect > 0) text("B", row.label + ", indirect costs", row.indirect, amount(indirect));
    text("B", row.label + ", total cash", row.total, amount(direct + indirect));
    if (!(direct > 0)) problems.push({ level: "warn", text: "The budget is zero. Add people and costs first." });
  }
  blanks.push({ section: "B", label: "Administrative unit fee rate", why: "Left blank, as on the model form." });
  text("B", "Project length (months)", "Project length months", app.months ? String(Math.round(num(app.months))) : "");
  need(profile.setupUnit, "Where grants are set up");
  text("B", "Where the grant will be set up", "faculty department where account is set up", profile.setupUnit);
  check("B", "Research at UBC Vancouver Campus", "UBC Vancouver Campus");

  // C. Resource implications
  need(profile.rooms, "The building and room");
  text("C", "Buildings and rooms", "building/room", profile.rooms);
  check("C", "Resource implications for: Dept or School", "Dept or School");
  radio("C", "Community-based research project", "community-based", opts.community === "Yes" ? "Yes" : "No");
  const counts = {};
  RPIF_GROUPS.forEach(function (g) { counts[g[0]] = 0; });
  (app.people || []).forEach(function (p) { const g = personRpifGroup(p); if (g !== "none") counts[g] += 1; });
  const anyone = RPIF_GROUPS.some(function (g) { return counts[g[0]] > 0; });
  radio("C", "Will HQP be involved", "HQP", anyone ? "Yes" : "No");
  RPIF_GROUPS.forEach(function (g) { if (counts[g[0]] > 0) text("C", g[1], g[2], String(counts[g[0]])); });

  // D. Certifications
  const certs = ((data && data.certificates) || []).filter(function (c) { return (app.certIds || []).indexOf(c.id) >= 0; });
  radio("D", "Humans, animals or biohazardous materials", "Humans Animlas", certs.length ? "Yes" : "No");
  Object.keys(CERT_BOXES).forEach(function (type) {
    const mine = certs.filter(function (c) { return c.type === type; });
    if (!mine.length) return;
    const box = CERT_BOXES[type];
    check("D", box.label, box.check);
    const numbers = mine.map(function (c) { return clean(c.number); }).filter(Boolean).join(", ");
    text("D", box.label + ", certificate number", box.number, numbers || "pending");
    mine.forEach(function (c) { if (c.expires && today && c.expires < today) problems.push({ level: "warn", text: box.label + " certificate " + (c.number || "") + " expired on " + c.expires + ". Renew it, or write \"pending\" as its number in Settings." }); });
  });

  // E to H
  const ownForm = opts.ownForm !== "No";
  radio("E", "Accompanying a grant application form", "Grant application form", ownForm ? "Yes" : "No");
  if (!ownForm) {
    blanks.push({ section: "F", label: "Sponsor contact", why: "Needed when there is no application form. Fill by hand." });
    blanks.push({ section: "G", label: "Conflict of interest", why: "Needed when there is no application form. Only the PI can answer." });
    blanks.push({ section: "H", label: "Additional information", why: "Needed when there is no application form. Fill by hand." });
  }

  // I. Signatures
  text("I", "PI name, printed", "Name (PI)", profile.name);
  text("I", "PI date", "Date PI", usDate(today));
  blanks.push({ section: "I", label: "All signatures", why: "PI, department head, director and dean sign themselves. Nothing is signed here." });
  blanks.push({ section: "I", label: "Research Services block", why: "For Research Services to complete." });

  return { fills: fills, blanks: blanks, problems: problems, counts: counts, amounts: amounts };
}

/** Text a standard PDF font can show. Anything else becomes a question mark, and the label is returned so it can be flagged. */
function printable(s) {
  let out = "", changed = false;
  const map = { "\u2018": "'", "\u2019": "'", "\u201C": "\"", "\u201D": "\"", "\u2013": "-", "\u2014": "-", "\u2026": "...", "\u00A0": " " };
  String(s).split("").forEach(function (ch) {
    if (map[ch]) { out += map[ch]; return; }
    const c = ch.charCodeAt(0);
    if ((c >= 32 && c <= 126) || (c >= 161 && c <= 255)) out += ch; else { out += "?"; changed = true; }
  });
  return { text: out, changed: changed };
}

/**
 * Writes a plan into the blank form. templateBytes is the blank RPIF as a Uint8Array.
 * Returns { bytes, done, missing: [box labels the form does not have], altered: [box labels with unusual characters] }.
 */
export async function fillRpif(templateBytes, plan) {
  const lib = await import("pdf-lib");
  const doc = await lib.PDFDocument.load(templateBytes);
  const form = doc.getForm();
  const helv = await doc.embedFont(lib.StandardFonts.Helvetica);
  const missing = [], altered = [];
  let done = 0;
  plan.fills.forEach(function (f) {
    let field;
    try { field = form.getField(f.name); } catch (e) { missing.push(f.label); return; }
    try {
      if (f.kind === "text") {
        const p = printable(f.value); if (p.changed) altered.push(f.label);
        field.setText(p.text);
        // Some boxes on the form (the title, the funding source) size their text to fill the box, which prints very large.
        // Those get the same 10 point size as the rest of the form, made smaller only if a long line would not fit.
        const da = field.acroField.getDefaultAppearance() || "";
        if (!da || /(^|\s)0(\.0+)?\s+Tf/.test(da)) {
          let size = 10;
          const w = field.acroField.getWidgets()[0];
          const width = w ? w.getRectangle().width - 6 : 0;
          if (width > 0 && !field.isMultiline()) { while (size > 6 && helv.widthOfTextAtSize(p.text, size) > width) size -= 0.5; }
          // A box can carry its own copy of the size setting, which would win over the one set here, so that copy is removed.
          field.acroField.getWidgets().forEach(function (wd) { if (wd.dict !== field.acroField.dict) wd.dict.delete(lib.PDFName.of("DA")); });
          if (da) field.setFontSize(size); else field.acroField.setDefaultAppearance("/Helv " + size + " Tf 0 g");
        }
      }
      else if (f.kind === "check") field.check();
      else if (f.kind === "radio") field.select(f.value);
      else if (f.kind === "select") field.select(f.value);
      done += 1;
    } catch (e) { missing.push(f.label); }
  });
  const bytes = await doc.save();
  return { bytes: bytes, done: done, missing: missing, altered: altered };
}
