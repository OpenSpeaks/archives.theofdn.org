// an item's record as a tagged PDF; npm run pdf <item id> [folder] makes one
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, mkdtempSync, copyFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ROOT, DATA_DIR, SITE_NAME, arkName, arkUrl } from "./config.js";
import { load, peopleOf, plain, isoOf, isrcOf, isrcShown } from "./records.js";
import { STRINGS } from "./strings.js";

const BROWSERS = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].filter(Boolean);

const LICENCE = { "cc-by-sa-4.0": "CC BY-SA 4.0", "cc-by-4.0": "CC BY 4.0", "cc-zero": "CC0" };
const CONTEXT = { field_recording: "Field recording", studio: "Studio", remote: "Remote", home: "Home" };
const langName = new Intl.DisplayNames(["en"], { type: "language" });

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const yesNo = (v) => (v === true ? "Yes" : v === false ? "No" : "");
const role = (r) => STRINGS.en["role" + r.charAt(0).toUpperCase() + r.slice(1).toLowerCase()] || r;

function length(s) {
  const n = Math.round(Number(s));
  return n ? `${Math.floor(n / 60)} min ${n % 60} s` : esc(s);
}

function trackName(code, col) {
  if (code === col.iso) return col.language;
  try {
    const n = langName.of(code);
    return n && n !== code ? n : code;
  } catch {
    return code;
  }
}

function table(rows) {
  rows = rows.filter((r) => r[1]);
  if (!rows.length) return "";
  return `<table>${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join("")}</table>`;
}

function record(it) {
  const tm = it.tome;
  const s = it.session;
  const c = s.collection;
  const oh = tm.oralHistory || {};
  const fp = tm.frameworkParams || {};
  const people = peopleOf(tm).map((p) => {
    const roles = p.roles.filter((r) => r !== "credited").map(role);
    return esc(p.name) + (roles.length ? ` (${esc(roles.join(", "))})` : "") + (p.qid ? `, Wikidata ${p.qid}` : "");
  });
  const others = (tm.extraTitles || []).map((e) => `<p lang="${esc(e.langCode)}">${esc(e.text)}</p>`).join("");
  const descs = (tm.extraDescriptions || []).map((e) => `<p lang="${esc(e.langCode)}">${esc(e.text)}</p>`).join("");
  const tracks = [{ language: tm.subtitleLanguage, creators: tm.subtitleCreators, editorsReviewers: tm.subtitleEditorsReviewers }, ...(tm.additionalSubtitles || [])];
  const subs = it.subtitles.map((x) => {
    const tr = tracks.find((y) => y.language === x.language) || {};
    const by = [tr.creators, tr.editorsReviewers].filter(Boolean).join(", ");
    return `${esc(trackName(x.language, c))}${by ? ": " + esc(by) : ""}`;
  });
  const ext = (tm.fileName?.split(".").pop() || "").toLowerCase();
  const files = [...(ext ? [[`${it.id}.${ext}`, `${it.id}/${ext}`]] : []), ...it.subtitles.map((x) => [`${it.id}.${x.language}.srt`, `${it.id}/${x.language}/srt`])];
  const ia = (tm.identifiers || []).find((i) => i.prop === "P724")?.value;
  const wd = typeof tm.wikidata === "object" ? tm.wikidata.item : "";
  const isrc = isrcOf(tm);

  return `<header>
${readFileSync(join(ROOT, "assets", "logo.svg"), "utf8").trim()}
<p class="ark"><a href="${arkUrl(it.id)}">${esc(arkName(it.id))}</a></p>
</header>
<main>
<h1>${esc(plain(tm.title))}</h1>
${others}
${tm.description ? `<p>${esc(plain(tm.description))}</p>` : ""}
${descs}
<h2>Recording</h2>
${table([
  ["Item", esc(arkName(it.id))],
  ["Part of", `Session ${s.n}, ${esc(arkName(s.id))}`],
  ["Language", `${esc(tm.language || c.language)} (${esc(isoOf(tm) || c.iso)})${c.wikidata ? `, Wikidata ${c.wikidata}` : ""}`],
  ["Variety", [tm.dialect, tm.dialectNames && tm.dialectNames !== tm.dialect ? `also called ${tm.dialectNames}` : ""].filter(Boolean).map(esc).join(", ")],
  ["People", people.join("<br>")],
  ["Place", esc(tm.recordingPlace)],
  ["Recorded", esc(tm.date || tm.year)],
  ["Released", esc(tm.releaseDate)],
  ["Length", length(tm.duration)],
  ["Project", esc(plain(tm.projectName))],
  ["Genre", esc(tm.genre)],
  ["Topic", esc(tm.topic)],
  ["Recording context", esc(CONTEXT[oh.recordingContext] || oh.recordingContext)],
  ["Equipment", esc(oh.recordingEquipment)],
  ["Licence", esc(LICENCE[tm.license] || tm.license)],
  ["Copyright", esc((tm.copyrightHolders || []).map((h) => h.displayName || h.creatorName).filter(Boolean).join(", "))],
])}
<h2>Oral Knowledge Framework</h2>
<h3>Provenance and consent${fp.p1 ? "" : " (not recorded)"}</h3>
${table([
  ["Interviewer", esc(oh.interviewer)],
  ["Recorded by", esc(oh.recorder || tm.recordist)],
  ["Consent", esc(oh.consentType)],
  ["Informed consent", yesNo(oh.consentInformed)],
  ["Consent can be withdrawn", yesNo(oh.consentRevocable)],
  ["Sensitive content", yesNo(oh.sensitiveContent)],
  ["Sensitive content notes", esc(oh.sensitiveContentNotes)],
  ["Consent recorded at", esc(oh.consentRecordLocation)],
])}
<h3>Community review${fp.p2 ? "" : " (not recorded)"}</h3>
${table([
  ["Reviewed by the community", yesNo(oh.communityReviewed)],
  ["Review date", esc(oh.communityReviewDate)],
  ["Reviewers", esc(oh.communityReviewers)],
])}
${oh.communityReviewNotes ? `<p>${esc(oh.communityReviewNotes)}</p>` : ""}
<h3>Subtitles and transcripts${fp.p3 ? "" : " (not recorded)"}</h3>
${table([
  ["Subtitles", subs.join("<br>")],
  ["Transcript", yesNo(oh.transcriptAvailable)],
  ["Transcript languages", esc(oh.transcriptLanguages)],
  ["Transcribed by", esc(oh.transcriptWriter)],
])}
<h2>Files</h2>
${table(files.map(([name, id]) => [esc(name), esc(arkName(id))]))}
<h2>Identifiers</h2>
${table([
  ["ARK", `<a href="${arkUrl(it.id)}">${esc(arkUrl(it.id))}</a>`],
  ["Internet Archive", ia ? `<a href="https://archive.org/details/${esc(ia)}">${esc(ia)}</a>` : ""],
  ["Wikidata", wd ? `<a href="https://www.wikidata.org/wiki/${esc(wd)}">${esc(wd)}</a>` : ""],
  ["Wikimedia Commons", tm.onCommons && tm.fileName ? esc("File:" + tm.fileName) : ""],
  ["Film DOI", tm.doi ? `<a href="https://doi.org/${esc(tm.doi)}">${esc(tm.doi)}</a>` : ""],
  ["IMDb", esc(tm.imdb)],
  ["ISRC", isrc ? esc(isrcShown(isrc)) : ""],
])}
</main>
<footer><p>${SITE_NAME} record.</p></footer>`;
}

const CSS = `@page { size: A4; margin: 20mm 20mm 18mm; }
body { font: 10pt/1.5 Inter, "Helvetica Neue", Arial, sans-serif; color: #000; background: #fff; margin: 0; }
header { border-bottom: 1.5pt solid #000; padding-bottom: 8pt; margin-bottom: 14pt; }
header svg { width: 62mm; height: auto; display: block; }
.ark { margin: 6pt 0 0; font-size: 9.5pt; }
a { color: #000; text-decoration: none; }
h1 { font-size: 18pt; line-height: 1.25; margin: 0 0 8pt; }
h2 { font-size: 12.5pt; margin: 18pt 0 6pt; padding-top: 6pt; border-top: .75pt solid #000; break-after: avoid; }
h3 { font-size: 10.5pt; margin: 12pt 0 4pt; break-after: avoid; }
p { margin: 0 0 7pt; max-width: 165mm; }
table { border-collapse: collapse; width: 100%; margin: 0 0 6pt; }
th, td { text-align: left; vertical-align: top; padding: 3pt 0; border-bottom: .5pt solid #000; }
th { font-weight: 600; width: 42mm; padding-right: 8pt; }
tr { break-inside: avoid; }
footer { margin-top: 18pt; font-size: 8.5pt; }`;

export const browser = BROWSERS.find((b) => existsSync(b));

export function recordPdf(it, pdf) {
  const tmp = mkdtempSync(join(tmpdir(), "osa-pdf-"));
  const html = join(tmp, `${it.id}.html`);
  writeFileSync(html, page(it));
  execFileSync(browser, ["--headless", "--disable-gpu", "--no-sandbox", "--no-pdf-header-footer", "--generate-pdf-document-outline", `--print-to-pdf=${pdf}`, "file://" + html], { stdio: "ignore" });
  rmSync(tmp, { recursive: true, force: true });
}

const page = (it) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(plain(it.tome.title))}, ${esc(arkName(it.id))}</title><style>${CSS}</style></head><body>${record(it)}</body></html>`;

// .cache/pdf keeps one PDF per version of a record's page, so a build only prints what changed
const CACHE = join(ROOT, ".cache", "pdf");
const used = new Set();

export function cachedPdf(it, pdf) {
  const name = `${it.id}-${createHash("sha256").update(page(it)).digest("hex").slice(0, 16)}.pdf`;
  const file = join(CACHE, name);
  used.add(name);
  if (!existsSync(file)) {
    mkdirSync(CACHE, { recursive: true });
    recordPdf(it, file);
  }
  copyFileSync(file, pdf);
}

export function pruneCache() {
  if (!existsSync(CACHE)) return;
  for (const f of readdirSync(CACHE)) if (!used.has(f)) rmSync(join(CACHE, f));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const id = process.argv[2];
  if (!id) {
    console.error("Usage: npm run pdf <item id> [folder], such as npm run pdf rnp002");
    process.exit(1);
  }
  const it = load(DATA_DIR).items.find((x) => x.id === id);
  if (!it) {
    console.error(`No item ${id} in data/.`);
    process.exit(1);
  }
  if (!browser) {
    console.error("Needs Chrome, Brave or Chromium. Set CHROME to its path.");
    process.exit(1);
  }
  const out = resolve(process.argv[3] || join(ROOT, "..", "pdf"));
  mkdirSync(out, { recursive: true });
  recordPdf(it, join(out, `${id}.pdf`));
  console.log(join(out, `${id}.pdf`));
}
