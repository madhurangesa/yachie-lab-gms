/**
 * Lab GMS — submission package
 * lib/package.js
 *
 * Puts the parts of a grant submission into one PDF, in the order chosen:
 * the RPIF, the budget and its justification (made here from the application),
 * and whatever PDFs or images the person adds. Everything happens in the
 * browser. Nothing is uploaded or stored.
 */
import { PDFDocument, PDFRef, PDFNull, PDFName, PDFSignature, StandardFonts, rgb } from "pdf-lib";

const LETTER = [612, 792];
const M = 54; // page margin, 0.75 inch

function money(n) { return "$" + Math.round(n || 0).toLocaleString("en-CA"); }

/** Text the built-in PDF font can draw. Anything else becomes a plain equivalent or "?". */
function plain(font, text) {
  const swap = { "\u2192": "->", "\u2264": "<=", "\u2265": ">=", "\u00a0": " ", "\u2009": " ", "\u202f": " ", "\u2011": "-", "\t": " " };
  let out = "";
  for (const ch of String(text == null ? "" : text)) {
    const c = swap[ch] !== undefined ? swap[ch] : ch;
    try { font.encodeText(c); out += c; } catch (e) { out += "?"; }
  }
  return out;
}
function wrap(font, size, text, width) {
  const lines = [];
  String(text).split("\n").forEach(function (para) {
    let line = "";
    para.split(/\s+/).filter(Boolean).forEach(function (word) {
      const next = line ? line + " " + word : word;
      if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
      else { lines.push(line); line = word; }
    });
    lines.push(line);
  });
  return lines;
}

/** The justification (the same blocks the Word file is made from) as PDF pages. */
export async function justificationPdf(blocks) {
  const doc = await PDFDocument.create();
  const reg = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = LETTER[0] - 2 * M;
  let page = doc.addPage(LETTER), y = LETTER[1] - M;
  const need = function (h) { if (y - h < M) { page = doc.addPage(LETTER); y = LETTER[1] - M; } };
  const style = { title: [16, bold, 10, 8], h1: [12.5, bold, 14, 5], h2: [11, bold, 9, 3], small: [9, reg, 0, 8], p: [10.5, reg, 0, 7] };
  blocks.forEach(function (b) {
    const st = style[b.type] || style.p; const size = st[0], lead = size * 1.35;
    y -= st[2];
    if (b.runs) {
      // bold lead-in followed by ordinary text, wrapped word by word
      const words = [];
      b.runs.forEach(function (r) { plain(reg, r.text).split(/(\s+)/).forEach(function (w) { if (w) words.push({ t: w, f: r.bold ? bold : reg }); }); });
      let x = M; need(lead);
      words.forEach(function (w) {
        if (/^\s+$/.test(w.t)) { if (x > M) x += reg.widthOfTextAtSize(" ", size); return; }
        const wd = w.f.widthOfTextAtSize(w.t, size);
        if (x + wd > M + W && x > M) { y -= lead; need(lead); x = M; }
        page.drawText(w.t, { x: x, y: y - size, size: size, font: w.f, color: rgb(0.1, 0.1, 0.1) });
        x += wd;
      });
      y -= lead;
    } else {
      wrap(st[1], size, plain(st[1], b.text), W).forEach(function (line) {
        need(lead);
        page.drawText(line, { x: M, y: y - size, size: size, font: st[1], color: b.type === "small" ? rgb(0.35, 0.35, 0.35) : rgb(0.1, 0.1, 0.1) });
        y -= lead;
      });
    }
    y -= st[3];
  });
  return doc.save();
}

/** The budget table, the same rows and numbers as the Budget step, as a PDF page. */
export async function budgetPdf(app, program, calc, meta) {
  const doc = await PDFDocument.create();
  const reg = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const N = calc.years.length, hasForm = calc.form.roundTo > 0;
  const cols = N + 1 + (hasForm ? 1 : 0);
  const wide = cols > 5;
  const size = wide ? [LETTER[1], LETTER[0]] : LETTER;
  const W = size[0] - 2 * M;
  const nameW = Math.min(230, W - cols * 78), colW = (W - nameW) / cols;
  const fs = colW < 84 ? 8.5 : 9.5, rowH = 19;
  let page = doc.addPage(size), y = size[1] - M;
  const text = function (t, x, yy, f, s, color) { page.drawText(plain(f, t), { x: x, y: yy, size: s, font: f, color: color || rgb(0.1, 0.1, 0.1) }); };
  const right = function (t, xRight, yy, f, s) { const tt = plain(f, t); page.drawText(tt, { x: xRight - f.widthOfTextAtSize(tt, s), y: yy, size: s, font: f, color: rgb(0.1, 0.1, 0.1) }); };
  const fit = function (t, f, s, w) { let tt = plain(f, t); while (tt.length > 3 && f.widthOfTextAtSize(tt, s) > w) tt = tt.slice(0, -2); return tt === plain(f, t) ? tt : tt + "..."; };

  text("Budget", M, y - 16, bold, 16); y -= 30;
  wrap(bold, 11, plain(bold, app.title || "Untitled application"), W).forEach(function (l) { text(l, M, y - 11, bold, 11); y -= 15; });
  const period = N && calc.years[0].from ? calc.years[0].from + " to " + calc.years[N - 1].to + ", " : "";
  text((program ? program.name + ". " : "") + period + (parseInt(app.months, 10) || 0) + " months." + (meta && meta.date ? " Prepared " + meta.date + (meta.by ? " by " + meta.by : "") + "." : ""), M, y - 9, reg, 9, rgb(0.35, 0.35, 0.35));
  y -= 26;

  const head = function () {
    calc.years.forEach(function (yr, i) { right(yr.label + (yr.months < 12 ? " (" + yr.months + " mo)" : ""), M + nameW + colW * (i + 1) - 4, y - fs, bold, fs); });
    right("Total", M + nameW + colW * (N + 1) - 4, y - fs, bold, fs);
    if (hasForm) right("Sponsor form", M + nameW + colW * (N + 2) - 4, y - fs, bold, fs);
    y -= rowH - 4;
    page.drawLine({ start: { x: M, y: y }, end: { x: M + W, y: y }, thickness: 0.8, color: rgb(0.3, 0.3, 0.3) });
    y -= 4;
  };
  const row = function (name, vals, total, form, f) {
    if (y - rowH < M) { page = doc.addPage(size); y = size[1] - M; head(); }
    text(fit(name, f, fs, nameW - 6), M, y - fs - 2, f, fs);
    vals.forEach(function (v, i) { right(money(v), M + nameW + colW * (i + 1) - 4, y - fs - 2, f, fs); });
    right(money(total), M + nameW + colW * (N + 1) - 4, y - fs - 2, f, fs);
    if (hasForm) right(money(form), M + nameW + colW * (N + 2) - 4, y - fs - 2, f, fs);
    y -= rowH;
    page.drawLine({ start: { x: M, y: y + 3 }, end: { x: M + W, y: y + 3 }, thickness: 0.3, color: rgb(0.8, 0.8, 0.8) });
  };
  head();
  calc.rows.forEach(function (r) { row(r.name, r.byYear, r.total, r.form, reg); });
  row("Total direct costs", calc.direct, calc.sums.direct, calc.form.direct, bold);
  row("Indirect costs" + (calc.rate ? " (" + (Math.round(calc.rate * 10000) / 100) + "%)" : ""), calc.indirect, calc.sums.indirect, calc.form.indirect, reg);
  row("Total request", calc.total, calc.sums.total, calc.form.total, bold);
  if (hasForm) { y -= 8; wrap(reg, 8.5, "The Sponsor form column is each line as a total for the whole term, rounded to " + money(calc.form.roundTo) + ".", W).forEach(function (l) { text(l, M, y - 8.5, reg, 8.5, rgb(0.35, 0.35, 0.35)); y -= 12; }); }
  return doc.save();
}

function kindOf(file) {
  const n = String(file.name || "").toLowerCase(), t = String(file.type || "").toLowerCase();
  if (t === "application/pdf" || /\.pdf$/.test(n)) return "pdf";
  if (t === "image/png" || /\.png$/.test(n)) return "png";
  if (t === "image/jpeg" || /\.jpe?g$/.test(n)) return "jpg";
  return "";
}
/** True for a file the package can take: a PDF, a PNG or a JPEG. */
export function canCombine(file) { return !!kindOf(file); }

/**
 * Combine the parts, in order. Each part is { label, files: [{ name, type, bytes }], keepForm? }.
 *
 * One part can be marked keepForm (the RPIF). Its PDF becomes the file everything else is inserted into, so its
 * boxes stay fillable and it can be signed inside the package. Any other PDF with a fillable form is flattened
 * first, so what was typed into it shows on every viewer.
 * Returns { bytes, pages, parts: [{ label, from, pages }], problems: [text], fillable: true|false }.
 */
export async function buildPackage(parts) {
  const report = [], problems = [];
  let out = null, baseIdx = -1, basePages = 0;
  const wanted = parts.findIndex(function (p) { return p.keepForm && p.files && p.files.length === 1 && kindOf(p.files[0]) === "pdf"; });
  if (wanted >= 0) {
    try {
      out = await PDFDocument.load(parts[wanted].files[0].bytes, { ignoreEncryption: true });
      baseIdx = wanted; basePages = out.getPageCount();
      let signed = false;
      try { signed = out.getForm().getFields().some(function (fl) { return fl instanceof PDFSignature && fl.acroField.dict.has(PDFName.of("V")); }); } catch (e) {}
      if (signed) problems.push(parts[wanted].files[0].name + " already carries a certificate signature. Adding documents around it makes Acrobat show that signature as no longer valid; typed or drawn signatures are not affected.");
    } catch (e) { out = null; baseIdx = -1; }
  }
  if (!out) out = await PDFDocument.create();
  let at = 0; // where the next page goes
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const startAt = at;
    if (i === baseIdx) { at += basePages; report.push({ label: part.label, from: startAt + 1, pages: basePages }); continue; }
    for (const file of part.files || []) {
      const kind = kindOf(file);
      try {
        if (kind === "pdf") {
          let src = await PDFDocument.load(file.bytes, { ignoreEncryption: true });
          try {
            const form = src.getForm();
            if (form.getFields().length) { form.flatten(); src = await PDFDocument.load(await src.save(), { ignoreEncryption: true }); }
          } catch (e) { src = await PDFDocument.load(file.bytes, { ignoreEncryption: true }); }
          const pages = await out.copyPages(src, src.getPageIndices());
          pages.forEach(function (pg) { out.insertPage(at, pg); at++; });
        } else if (kind === "png" || kind === "jpg") {
          const img = kind === "png" ? await out.embedPng(file.bytes) : await out.embedJpg(file.bytes);
          const land = img.width > img.height;
          const size = land ? [LETTER[1], LETTER[0]] : LETTER;
          const page = out.insertPage(at, size); at++;
          const k = Math.min((size[0] - 2 * 36) / img.width, (size[1] - 2 * 36) / img.height, 1.5);
          page.drawImage(img, { x: (size[0] - img.width * k) / 2, y: (size[1] - img.height * k) / 2, width: img.width * k, height: img.height * k });
        } else problems.push(file.name + " was left out: only PDF, PNG and JPEG files can be combined.");
      } catch (e) {
        problems.push(file.name + " could not be read and was left out" + (e && /encrypt/i.test(e.message || "") ? " (it is password protected)" : "") + ".");
      }
    }
    if (at - startAt > 0) report.push({ label: part.label, from: startAt + 1, pages: at - startAt });
  }
  if (out.getPageCount() === 0) throw new Error("There is nothing to combine yet.");
  // A flattened form can leave references to objects that no longer exist. Give each one an empty object,
  // so strict PDF readers do not report the file as damaged.
  for (let n = 1; n <= out.context.largestObjectNumber; n++) {
    const ref = PDFRef.of(n, 0);
    if (out.context.lookup(ref) === undefined) out.context.assign(ref, PDFNull);
  }
  out.setTitle("Submission package");
  return { bytes: await out.save({ useObjectStreams: false, updateFieldAppearances: false }), pages: out.getPageCount(), parts: report, problems: problems, fillable: baseIdx >= 0 };
}

/** A date some business days before another (weekends skipped, statutory holidays not known here). */
export function businessDaysBefore(iso, n) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return "";
  const d = new Date(iso + "T12:00:00Z");
  let left = n;
  while (left > 0) { d.setUTCDate(d.getUTCDate() - 1); const wd = d.getUTCDay(); if (wd !== 0 && wd !== 6) left--; }
  return d.toISOString().slice(0, 10);
}
