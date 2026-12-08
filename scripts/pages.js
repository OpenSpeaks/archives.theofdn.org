import { BASE, SITE_URL, ARK_NAAN, ARK_SHOULDER, arkName, arkUrl } from "./config.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isoOf, plain, mediaUrl, posterUrl, peopleOf, QIDS, PROJECTS, isrcOf, isrcShown } from "./records.js";
import { personKey, languageKey } from "./data-strings.js";
import { ROOT } from "./config.js";
import { createHash } from "node:crypto";
import { people, dateOf } from "./bibtex.js";
import { citations } from "./cite.js";
import { t, raw, lookup, page, getLang, LANGS, STRINGS, DATA, CLIENT } from "./strings.js";

const PLACES = JSON.parse(readFileSync(join(ROOT, "data", "places.json"), "utf8"));
// a short name like "Dehradun" falls back to the full one in places.json
const placeAt = (p) => (PLACES[p] || PLACES[Object.keys(PLACES).find((k) => k.startsWith(p + ", "))])?.at;

// several places in short: "Balasore and Mayurbhanj, Odisha, India"
// keeps the shared tail once and, before it, the largest unit of each place
function shortPlaces(list) {
  const full = list.map((p) => (p.includes(", ") ? p : Object.keys(PLACES).find((k) => k.startsWith(p + ", ")) || p));
  const parts = [...new Set(full)].map((p) => p.split(", "));
  if (parts.length === 1) return placeOf(full[0]);
  let shared = 0;
  while (parts.every((x) => x.length > shared + 1 && x.at(-1 - shared) === parts[0].at(-1 - shared))) shared++;
  if (!shared) return parts.map((x) => placeOf(x.join(", "))).join("; ");
  const unit = (u) => {
    const own = dt(`place.${u}`, "") || dt(`place.${u} district`, "") || u;
    return own.replace(/ \(.*\)$/, "").replace(/ (district|ଜିଲ୍ଲା)$/, "");
  };
  return names([...new Set(parts.map((x) => unit(x.at(-1 - shared))))]) + ", " + placeOf(parts[0].slice(-shared).join(", "));
}

// one pin per recording place, languages recorded there together
export function pins(collections) {
  const at = new Map();
  for (const c of collections) {
    for (const it of c.sessions.flatMap((s) => s.items)) {
      const place = it.tome.recordingPlace || c.place;
      const xy = placeAt(place) || c.map;
      const key = xy.join();
      if (!at.has(key)) at.set(key, { at: xy, place: placeOf(place), langs: [] });
      const pin = at.get(key);
      const l = pin.langs.find((x) => x.iso === c.iso) || pin.langs[pin.langs.push({ iso: c.iso, name: langOf(c), items: 0 }) - 1];
      l.items++;
    }
  }
  return [...at.values()];
}

const LEAFLET = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min";
const LOGO = readFileSync(join(ROOT, "assets", "logo.svg"), "utf8").trim();

export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// files and data stay at the root for every language
const u = (path) => BASE + path.replace(/^\//, "");
// the CDN keeps style.css and site.js for hours, so each build links them by content
const versioned = (name) => u(name) + "?v=" + createHash("md5").update(readFileSync(join(ROOT, "static", name))).digest("hex").slice(0, 8);
const site = () => raw("siteName");

// names and record text in the page language, from strings/data/<code>.json
const dt = (key, fallback) => (getLang() !== "en" && DATA[getLang()][key]) || fallback;
export const langOf = (c) => dt(languageKey(c), c.language);
// each part of a place (village, district, state, country) is translated once
const placeOf = (p) => String(p || "").split(", ").map((x) => dt(`place.${x}`, x)).join(", ");
const who = (name) => dt(personKey({ name }), name);
const varietyOf = (v) => dt(`variety.${v}`, v);
// authority records, set by the build
let personOf = () => null;
export const setPersonOf = (f) => (personOf = f);
const personLink = (name) => {
  const a = personOf(name);
  return a ? `<a href="${page(a.id + "/")}">${esc(who(name))}</a>` : esc(who(name));
};
const lectLink = (v, text) => (v ? `<a href="${page(v.id + "/")}">${esc(text)}</a>` : esc(text));
const projectOf = (p) => dt(`project.${p}`, p);
function projectLink(p) {
  const x = PROJECTS[p];
  if (!x) return esc(projectOf(p));
  const name = x.wikidata ? `<a href="https://www.wikidata.org/wiki/${x.wikidata}">${esc(projectOf(p))}</a>` : esc(projectOf(p));
  return x.lccn ? `${name} (<a href="https://lccn.loc.gov/${x.lccn}">LCCN ${x.lccn}</a>)` : name;
}
// Tome's own text in the page language comes first
const inLang = (list) => (list || []).find((x) => x.langCode === getLang() && x.text)?.text;
const titleOf = (it) => plain((getLang() !== "en" && inLang(it.tome.extraTitles)) || dt(`${it.id}.title`, it.tome.title));
const descOf = (it) => plain((getLang() !== "en" && inLang(it.tome.extraDescriptions)) || dt(`${it.id}.description`, it.tome.description));

// every language the item's title or description is written in, English first
function versions(it) {
  const tm = it.tome;
  const own = (list, code) => (list || []).find((x) => x.langCode === code && x.text)?.text;
  const data = (code, f) => code !== "en" && DATA[code]?.[`${it.id}.${f}`];
  const codes = new Set(["en", ...[...(tm.extraTitles || []), ...(tm.extraDescriptions || [])].filter((x) => x.text).map((x) => x.langCode)]);
  for (const l of LANGS) if (data(l, "title") || data(l, "description")) codes.add(l);
  const rank = (code) => (code === "en" ? 0 : code === it.session.collection.iso ? 1 : 2);
  return [...codes].sort((a, b) => rank(a) - rank(b)).map((code) => {
    const title = own(tm.extraTitles, code) || data(code, "title");
    const desc = own(tm.extraDescriptions, code) || data(code, "description");
    return { code, title: plain(title || tm.title), titleLang: title ? code : "en", desc: plain(desc || tm.description || ""), descLang: desc ? code : "en" };
  });
}

function versionName(code, c) {
  const name = code === c.iso ? dt(languageKey(c), c.language) : displayName("language", code) || code;
  let self;
  try { self = new Intl.DisplayNames([code], { type: "language", fallback: "none" }).of(code); } catch {}
  return self && self !== name ? `${name} (${self})` : name;
}

const displayNames = {};
function displayName(type, code) {
  const key = getLang() + type;
  displayNames[key] ||= new Intl.DisplayNames([getLang(), "en"], { type, fallback: "none" });
  try { return displayNames[key].of(code); } catch { return undefined; }
}

// en -> English, gju-deva -> Gujari (Devanagari), using the collection's own name for its code
export function trackLabel(code, col) {
  const [base, script] = code.split("-");
  const name = base === col.iso ? col.language : displayName("language", base) || base;
  const s = script?.length === 4 && displayName("script", script[0].toUpperCase() + script.slice(1));
  return s ? `${name} (${s})` : name;
}

export function names(list) {
  if (list.length < 2) return list.join("");
  return list.slice(0, -1).join(", ") + raw("and") + list[list.length - 1];
}

// Tome role codes, shown in the page language
const role = (r) => {
  const key = "role" + r.trim().charAt(0).toUpperCase() + r.trim().slice(1).toLowerCase();
  return key in STRINGS.en ? raw(key) : r.trim();
};
const roles = (list) => list.map(role).join(", ");

// Tome writes seconds, "6:18 min", "06 min 18 sec" or "1:02:05"
function mins(s) {
  const v = String(s || "");
  const ms = /(\d+)\s*min\D+(\d+)\s*sec/i.exec(v);
  const n = ms ? ms[1] * 60 + Number(ms[2]) : /:/.test(v) ? v.replace(/[^\d:]/g, "").split(":").reduce((t, x) => t * 60 + Number(x), 0) : Math.round(Number(v));
  if (!n) return "";
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}

const LICENCE = { "cc-by-sa-4.0": "CC BY-SA 4.0", "cc-by-4.0": "CC BY 4.0", "cc-zero": "CC0" };
const COPY_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 1h9v11H5zM2 4v11h9" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

// the short id on show, the full link on the clipboard
export function pid(id) {
  return `<button type="button" class="pid" data-url="${arkUrl(id)}" aria-label="${t("copyLink", { id: esc(arkName(id)) })}"><code>${esc(arkName(id))}</code>${COPY_ICON}<span class="pid-done" aria-live="polite"></span></button>`;
}

function fields(rows) {
  return `<dl class="fields">${rows.filter((r) => r[1]).map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
}

function citeBox(text) {
  return `<div class="cite"><span>${t("cite")}</span><p>${esc(text)}</p><button type="button" class="copy" data-cite="${esc(text)}">${t("copy")}</button></div>`;
}

const STYLES = [["chicago", "Chicago"], ["apa", "APA"], ["mla", "MLA"], ["bibtex", "BibTeX"]];

function citeItem(it) {
  const c = citations(it);
  return `<div class="cite"><label><span>${t("cite")}</span> <select class="cite-style" aria-label="${t("citeStyle")}">${STYLES.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></label>
${STYLES.map(([k], i) => `<p data-style="${k}"${i ? " hidden" : ""}>${esc(c[k])}</p>`).join("")}
<div class="cite-do"><button type="button" class="copy" data-cite="${esc(c.chicago)}">${t("copy")}</button><a href="${u(`${it.session.id}/${it.id}.bib`)}" download>${t("downloadBib")}</a></div></div>`;
}

// handle prefixes of the archives we deposit with
const HANDLE_PREFIX = { "11341": "Language Archive Cologne", "2196": "Endangered Languages Archive" };
const handleArchive = (h) => HANDLE_PREFIX[String(h).split("/")[0]] || "Handle " + h;

function deposits(item) {
  const tm = item.tome;
  const out = [];
  for (const i of (tm.identifiers || []).filter((x) => x.value?.trim())) {
    if (i.prop === "P1184") out.push(`<a href="https://hdl.handle.net/${esc(i.value)}">${handleArchive(i.value)}</a>`);
    if (i.prop === "P724") out.push(`<a href="https://archive.org/details/${esc(encodeURIComponent(i.value.trim()))}">Internet Archive</a>`);
  }
  if (tm.onCommons && tm.fileName) out.push(`<a href="https://commons.wikimedia.org/wiki/File:${esc(encodeURIComponent(tm.fileName.replaceAll(" ", "_")))}">Wikimedia Commons</a>`);
  return out.join("<br>");
}

function ticks(collections, active) {
  return collections.map((c) => `<a href="${page(c.iso + "/")}" class="${c.iso === active ? "on" : ""}" title="${esc(langOf(c))}" aria-label="${esc(langOf(c))}"${c.iso === active ? ' aria-current="page"' : ""}></a>`).join("");
}

function credits(photos) {
  const seen = new Set();
  const pics = photos.filter((p) => p && !seen.has(p.src) && seen.add(p.src));
  if (!pics.length) return "";
  return `<section class="credits-page"><h2>${t("creditsTitle")}</h2>
<p>${t("creditsPhotos", { list: pics.map((p) => t("creditsPhoto", { of: esc(p.of), by: esc(p.by.split(" / ").map(who).join(" / ")) })).join("; ") })}</p>
</section>`;
}

// language codes as outlines from Noto Sans Bold and Noto Sans Oriya Bold, so they look the same without the fonts
const CODES = {
  en: ["16.71 10.0", "M5.8 10H0V0H5.8V1.7H2.1V3.9H5.5V5.7H2.1V8.2H5.8ZM16.7 10H14L9.7 2.4H9.6Q9.6 3.2 9.7 3.9Q9.7 4.6 9.7 5.3V10H7.8V0H10.5L14.9 7.5H14.9Q14.9 6.8 14.9 6.1Q14.8 5.4 14.8 4.7V0H16.7Z"],
  or: ["9.93 10.73", "M5.8 10.7Q4 10.7 2.7 10.1Q1.4 9.5 0.7 8.3Q0 7.2 0 5.6Q0 3.9 0.7 2.5Q1.4 1.1 2.7 0L4.1 1.3Q3.5 1.8 3.1 2.4Q2.6 3.1 2.3 3.9Q2 4.7 2 5.6Q2 6.6 2.5 7.3Q2.9 8.1 3.8 8.5Q4.6 8.9 5.8 8.9Q6.8 8.9 7.4 8.6Q7.9 8.3 7.9 7.8Q7.9 7.4 7.6 7.2Q7.2 7 6.6 7Q5.9 7 5.1 7.3L4.3 5.8L6.3 5.1Q6.6 5 6.9 4.9Q7.3 4.7 7.5 4.5Q7.8 4.2 7.8 3.8Q7.8 3.5 7.5 3.2Q7.2 3 6.8 3Q6.3 3 6.1 3.3Q5.8 3.5 5.8 3.9Q5.8 4.1 6 4.5L4.1 5.1Q3.8 4.3 3.8 3.6Q3.8 2.5 4.6 1.9Q5.4 1.3 6.8 1.3Q8.3 1.3 9 2Q9.8 2.6 9.8 3.6Q9.8 4.2 9.5 4.6Q9.3 5 9 5.3Q8.6 5.6 8.2 5.8Q9.1 6.1 9.5 6.6Q9.9 7.2 9.9 8Q9.9 9.3 8.8 10Q7.8 10.7 5.8 10.7Z"],
};

function code(l) {
  const name = esc(STRINGS[l].langName);
  if (!CODES[l]) return name;
  const [size, d] = CODES[l];
  return `<svg viewBox="0 0 ${size}" role="img" aria-label="${name}"><path d="${d}"/></svg>`;
}

// every language as a short code, the current one marked; a menu once there are more than two
function switcher(path) {
  if (path === null) return "";
  const codes = LANGS.map((l) => l === getLang()
    ? `<span class="on" lang="${l}" aria-current="true" title="${esc(STRINGS[l].langName)}">${code(l)}</span>`
    : `<a href="${page(path, l)}" lang="${l}" hreflang="${l}" title="${esc(STRINGS[l].langName)}">${code(l)}</a>`);
  return `<span class="switch" role="group" aria-label="${t("navLanguage")}">${codes.join("")}</span>`;
}

// title comes in escaped; path null for pages only in English
export function shell({ title, path, body, collections, active = "", head = "", script = "" }) {
  const at = collections.findIndex((c) => c.iso === active);
  const pad = (n) => String(n).padStart(3, "0");
  const strings = Object.fromEntries(CLIENT.map((k) => [k, lookup(k)]));
  return `<!doctype html>
<html lang="${getLang()}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>try { document.documentElement.dataset.theme = localStorage.theme || ""; } catch (e) {}</script>
<title>${title}</title>
<meta name="description" content="${t("metaDescription")}">
<meta name="robots" content="noai, noimageai">
<meta name="tdm-reservation" content="1">
<meta name="tdm-policy" content="${SITE_URL}about/#reuse">
<meta property="og:site_name" content="${esc(site())}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${t("metaDescription")}">
<meta property="og:image" content="${SITE_URL}icon-512.png">
<link rel="icon" href="${u("favicon.ico")}" sizes="48x48">
<link rel="icon" href="${u("favicon.svg")}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${u("apple-touch-icon.png")}">
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", name: site(), url: SITE_URL, image: SITE_URL + "icon-512.png", usageInfo: SITE_URL + "about/#reuse" })}</script>
${path === null ? "" : LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${page(path, l)}">`).join("\n")}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..800&family=Inter+Tight:wght@600..900&display=swap">
<link rel="stylesheet" href="${versioned("style.css")}">
${head}</head>
<body>
<a class="skip" href="#main">${t("skip")}</a>
<header class="paper">
  <div class="wrap bar">
    <a class="mark" href="${page("")}">${LOGO}</a>
    <button type="button" class="kebab" aria-expanded="false" aria-controls="menu" aria-label="${t("navMenu")}"><svg viewBox="0 0 4 18" aria-hidden="true"><circle cx="2" cy="2" r="2"/><circle cx="2" cy="9" r="2"/><circle cx="2" cy="16" r="2"/></svg></button>
    <nav id="menu" aria-label="${t("navMain")}">
      <a href="${page("")}#languages">${t("navLanguages")}</a>
      <a href="${page("people/")}"${path === "people/" ? ' aria-current="page"' : ""}>${t("navPeople")}</a>
      <a href="${page("data/")}"${path === "data/" ? ' aria-current="page"' : ""}>${t("navData")}</a>
      <a href="${page("publications/")}"${path === "publications/" ? ' aria-current="page"' : ""}>${t("navPublications")}</a>
      <a href="${page("about/")}"${path === "about/" ? ' aria-current="page"' : ""}>${t("navAbout")}</a>
      ${switcher(path)}
      <button type="button" class="night" aria-pressed="false" aria-label="${t("nightMode")}" title="${t("nightMode")}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 1a7 7 0 1 0 9 9A6 6 0 0 1 6 1z"/></svg></button>
    </nav>
  </div>
  <div class="wrap"><nav class="ticks" aria-label="${t("navLanguages")}">${ticks(collections, active)}</nav></div>
</header>
<main id="main">
${body}
</main>
<footer class="paper">
  <div class="wrap"><div class="ticks" aria-hidden="true">${collections.map((c) => `<span class="${c.iso === active ? "on" : ""}"></span>`).join("")}</div></div>
  <div class="wrap footcols">
    <nav aria-label="${t("footArchive")}"><h2>${t("footArchive")}</h2><ul><li><a href="${page("about/")}">${t("navAbout")}</a></li><li><a href="${page("")}#languages">${t("navLanguages")}</a></li><li><a href="${page("people/")}">${t("navPeople")}</a></li><li><a href="${page("data/")}">${t("navData")}</a></li><li><a href="${page("publications/")}">${t("navPublications")}</a></li></ul></nav>
    <nav aria-label="${t("footGuides")}"><h2>${t("footGuides")}</h2><ul><li><a href="https://archivingthepresent.cc/manual/appendix-b/">${t("guideFramework")}</a></li><li><a href="https://archivingthepresent.cc/manual/appendix-a/">${t("guideStyle")}</a></li></ul></nav>
    <nav aria-label="${t("footTools")}"><h2>${t("footTools")}</h2><ul><li><a href="https://tome.toolforge.org/">Tome</a></li><li><a href="https://subtitler.toolforge.org/">Subtitler</a></li><li><a href="https://bento.toolforge.org/">Bento</a></li></ul></nav>
  </div>
  <div class="wrap bar">
    <span></span>
    <svg class="logo" viewBox="-4 -1 96 96" role="img" aria-label="OpenSpeaks"><path d="M46.92,3.92C23.22,4.05,3.79,23.35,3.79,47.18c0,9.71,3.25,19.13,9.28,26.79L-.39,86.14c-1.69,1.52-.6,4.31,1.66,4.31h45.65c23.84,0,43.13-19.26,43.26-43.13,0-11.47-4.41-22.34-12.66-30.6-8.09-8.22-19-12.66-30.6-12.79ZM46.92,83.81h-.13l-34.74-.13,10.31-9.28-2.22-2.49c-6.17-6.76-9.71-15.61-9.71-24.86,0-20.02,16.48-36.33,36.5-36.33,9.85,0,19,3.81,25.89,10.74,6.93,6.93,10.74,16.18,10.61,25.89.12,20.15-16.36,36.46-36.51,36.46Z"/><circle cx="34.12" cy="48.15" r="3.51"/><circle cx="45.63" cy="48.15" r="3.51"/><circle cx="57.13" cy="48.15" r="3.51"/></svg>
    <span class="count">${pad(at + 1)}/${pad(collections.length)}</span>
  </div>
  <div class="wrap credits"><p>${t("footNote", { year: new Date().getFullYear(), site: esc(site()), host: t("hostName"), cc: `<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>`, code: `<a href="https://github.com/OpenSpeaks/archives.theofdn.org/blob/main/LICENSE">${t("siteCode")}</a>` })}</p></div>
</footer>
<script>var STRINGS = ${JSON.stringify(strings).replace(/</g, "\\u003c")};</script>
${script}<script src="${versioned("site.js")}"></script>
</body>
</html>
`;
}

const count = (c) => c.sessions.reduce((m, s) => m + s.items.length, 0);
const title = (...parts) => [...parts.map(esc), esc(site())].join(" – ");

export function home(collections, places) {
  const sessions = collections.reduce((n, c) => n + c.sessions.length, 0);
  const items = collections.reduce((n, c) => n + count(c), 0);
  const words = collections.reduce((n, c) => n + c.wordlists.reduce((m, w) => m + w.words.length, 0), 0);
  const body = `<section class="wrap intro">
<h1 class="display">${t("homeTitle", { n: collections.length })}</h1>
<p class="lede">${t("homeLede", { sessions, items, words: words.toLocaleString("en-IN") })}</p>
</section>
<section class="map-band" aria-label="${t("homeMap")}"><div id="atlas"></div></section>
<section class="wrap index" id="languages"><h2>${t("navLanguages")}</h2><ul class="langs">
${collections.map((c) => `<li><a href="${page(c.iso + "/")}"><span class="code">${c.iso.toUpperCase()}</span><span><span class="lname">${esc(langOf(c))}</span><span class="lplace">${esc(shortPlaces(c.places))}</span></span><span class="num">${t("homeCount", { sessions: c.sessions.length, items: count(c) })}</span></a></li>`).join("\n")}
</ul></section>`;
  return shell({
    title: esc(site()), path: "", body, collections,
    head: `<link rel="stylesheet" href="${LEAFLET}.css">\n`,
    script: `<script src="${LEAFLET}.js"></script>\n<script>var places = ${JSON.stringify(places)};</script>\n`,
  });
}

const itemCount = (n) => t(n === 1 ? "itemOne" : "itemMany", { n });

function sessionRow(s) {
  return `<li><a href="${page(s.id + "/")}">${s.portrait ? `<img src="${esc(s.portrait.src)}" alt="">` : '<span class="noimg"></span>'}<span><span class="lname">${esc(names(s.speakers.map(who)))}</span><span class="lplace">${s.items.map((it) => esc(titleOf(it))).join(", ")}</span></span><span class="num">${itemCount(s.items.length)}</span></a></li>`;
}

export function collectionPage(c, collections) {
  const groups = new Map();
  for (const s of c.sessions) {
    if (!groups.has(s.variety)) groups.set(s.variety, []);
    groups.get(s.variety).push(s);
  }
  const projects = [...new Set(c.sessions.flatMap((s) => s.projects))];
  const varieties = [...groups.keys()].filter(Boolean);
  const photos = [c.cover && { ...c.cover, of: raw("cover") }, ...c.sessions.map((s) => s.portrait && { ...s.portrait, of: who(s.people[0]?.name || "") })];
  const extras = c.extras.length ? `<h2 class="sub">${t("otherFiles")}</h2>
<ul class="filelist">${c.extras.map((x) => `<li id="${x.id.split("-")[1]}"><span class="fname">${esc(x.title)}</span><span class="fmeta">${esc(x.fileName)}</span>${pid(x.id)}<a class="get" href="${esc(x.url)}">${t("open")}</a></li>`).join("")}</ul>` : "";
  const body = `<div class="wrap collection">
<p class="crumbs"><a href="${page("")}#languages">${t("navLanguages")}</a> / ${esc(langOf(c))}</p>
<div class="chead"><div><h1 class="display">${esc(langOf(c))}</h1><p class="project">${esc(projects.map(projectOf).join(", "))}</p>${pid(c.iso)}</div>${c.cover ? `<img src="${esc(c.cover.src)}" alt="">` : ""}</div>
<div class="two">
${fields([
  ["fieldLanguage", `${lectLink(c.lect, langOf(c))} (${c.iso})`],
  ["fieldVarieties", varieties.map((v) => lectLink(varietyLect(c, v), varietyOf(v))).join(", ")],
  ["fieldProjects", projects.map(projectLink).join("<br>")],
  ["fieldPlace", c.places.map((p) => esc(placeOf(p))).join("<br>")],
  ["fieldSessions", String(c.sessions.length)],
  ["fieldItems", String(count(c))],
  ["fieldDeposited", (c.deposits || []).map((d) => `<a href="${esc(d.url)}">${esc(d.label)}</a>`).join("<br>")],
])}
${citeBox(`${c.language} [${c.iso}]. ${site()}. ${arkUrl(c.iso)}`)}
</div>
${[...groups].map(([variety, list]) => `<h2 class="sub">${variety ? esc(varietyOf(variety)) : t("recordingSessions")}</h2>\n<ol class="recs">${list.map(sessionRow).join("")}</ol>`).join("\n")}
${c.wordlists.length ? `<h2 class="sub">${t("wordLists")}</h2>\n<ol class="recs">${c.wordlists.map((w) => `<li><a href="${page(w.id + "/")}"><span class="noimg"></span><span><span class="lname">${esc(dt(`${w.id}.title`, w.title))}</span><span class="lplace">${esc(who(w.speaker))}${w.dialect ? `, ${esc(varietyOf(w.dialect))}` : ""}</span></span><span class="num">${t("wordCount", { n: w.words.length.toLocaleString("en-IN") })}</span></a></li>`).join("")}</ol>` : ""}
${extras}
${credits(photos)}
</div>`;
  return shell({ title: title(langOf(c)), path: c.iso + "/", body, collections, active: c.iso });
}

const varietyLect = (c, v) => c.sessions.flatMap((s) => s.items).find((it) => it.tome.dialect === v && it.lect !== c.lect)?.lect;

const SPEAKING = /speaker|interviewee|singer|performer|participant/i;

function itemRows(list) {
  return `<ol class="recs">${list.map(({ it, roles: r }) => `<li><a href="${page(it.session.id + "/")}#${it.id}">${it.session.portrait ? `<img src="${esc(it.session.portrait.src)}" alt="">` : '<span class="noimg"></span>'}<span><span class="lname">${esc(titleOf(it))}</span><span class="lplace">${esc(it.lect ? lectName(it.lect) : langOf(it.session.collection))}${r?.length ? ` · ${esc(roles(r.filter((x) => x.toLowerCase() !== "participant")))}` : ""}</span></span><span class="num">${esc(it.id)}</span></a></li>`).join("")}</ol>`;
}

function wordlistRows(list) {
  return list.length ? `<h2 class="sub">${t("wordLists")}</h2>\n<ol class="recs">${list.map((w) => `<li><a href="${page(w.id + "/")}"><span class="noimg"></span><span><span class="lname">${esc(dt(`${w.id}.title`, w.title))}</span><span class="lplace">${esc(who(w.speaker))}${w.lect ? `, ${esc(lectName(w.lect))}` : ""}</span></span><span class="num">${t("wordCount", { n: w.words.length.toLocaleString("en-IN") })}</span></a></li>`).join("")}</ol>` : "";
}

function lectName(v) {
  const c = v.items[0]?.session.collection;
  if (v.level === "language" && c) return langOf(c);
  return v.name;
}

export function personPage(a, collections) {
  const lects = [...new Set([...a.items.filter((x) => x.roles.some((r) => SPEAKING.test(r)) || !x.roles.length).map((x) => x.it.lect), ...a.wordlists.map((w) => w.lect)].filter(Boolean))];
  const name = who(a.name);
  const body = `<div class="wrap collection">
<p class="crumbs"><a href="${page("")}">${esc(site())}</a> / ${esc(name)}</p>
<div class="chead"><div><h1 class="display small">${esc(name)}</h1>${a.description ? `<p class="project">${esc(a.description)}</p>` : ""}${pid(a.id)}</div>${a.image ? `<img src="https://commons.wikimedia.org/wiki/Special:FilePath/${esc(encodeURIComponent(a.image))}?width=500" alt="${esc(name)}">` : ""}</div>
${fields([
  ["fieldOtherNames", esc([a.name !== name && a.name, ...(a.otherNames || [])].filter(Boolean).join(", "))],
  ["fieldBorn", a.born && when(a.born)],
  ["fieldDied", a.died && when(a.died)],
  ["fieldSpeaks", [...lects.map((v) => lectLink(v, lectName(v))), ...(a.languagesSpoken || []).filter((l) => !lects.some((v) => v.wikidata === l.wikidata)).map((l) => esc(l.name))].join(", ")],
  ["fieldWork", esc((a.occupations || []).map((o) => o.name).join(", "))],
  ["fieldWikidata", a.wikidata && `<a href="https://www.wikidata.org/wiki/${esc(a.wikidata)}">${esc(a.wikidata)}</a>`],
  ["fieldPhoto", a.image && `<a href="https://commons.wikimedia.org/wiki/File:${esc(encodeURIComponent(a.image.replaceAll(" ", "_")))}">${esc([a.imageBy, a.imageLicence].filter(Boolean).join(", ") || a.image)}</a>`],
  ["fieldMetadata", `<a href="${u(`${a.id}/${a.id}.json`)}">JSON</a>`],
])}
${a.items.length ? `<h2 class="sub">${t("items")}</h2>\n${itemRows(a.items)}` : ""}
${wordlistRows(a.wordlists)}
</div>`;
  return shell({ title: title(name), path: a.id + "/", body, collections });
}

// everyone named in the records, with each role they hold
const AS = { interviewee: "speaker", participant: "speaker", singer: "speaker", performer: "speaker", narrator: "speaker" };
const ROLE_ORDER = ["speaker", "interviewer", "documenter", "recordist", "cinematographer", "photographer", "director", "producer", "editor", "writer", "transcriber", "subtitler", "translator", "subtitleeditor", "reviewer", "advisor", "archivist"];

function directory(collections) {
  const all = new Map();
  const add = (name, r, qid) => {
    name = String(name || "").trim();
    r = AS[r.toLowerCase()] || r.toLowerCase();
    if (!name || !ROLE_ORDER.includes(r)) return;
    const a = personOf(name, qid);
    const key = a?.id || name;
    if (!all.has(key)) all.set(key, { a, name: a?.name || name, roles: new Set() });
    all.get(key).roles.add(r);
  };
  // "Name (subtitler), Name2 (editor)"; a bare name takes the field's role
  const credit = (s, plain, editor) => {
    for (const part of String(s || "").split(/,(?![^(]*\))/)) {
      const m = /^\s*(.+?)\s*(?:\(([^)]*)\))?\s*$/.exec(part);
      if (m) for (const r of (m[2] || plain).split(",")) add(m[1], r.trim() === "editor" ? editor : r.trim());
    }
  };
  for (const c of collections) {
    for (const p of [c.cover, ...c.sessions.map((s) => !s.portrait?.wikidata && s.portrait)]) for (const name of String(p?.by || "").split(" / ")) add(name, "photographer");
    for (const w of c.wordlists) {
      add(w.speaker, "speaker");
      add(w.recordist, "recordist");
    }
    for (const it of c.sessions.flatMap((s) => s.items)) {
      const tm = it.tome;
      for (const p of peopleOf(tm)) for (const r of p.roles.length ? p.roles : ["speaker"]) add(p.name, r, p.qid);
      for (const k of ["recordist", "cinematographer", "editor", "director", "producer", "writer"]) for (const name of String(tm[k] || "").split(", ")) add(name, k);
      for (const x of tm.copyrightHolders || []) add(x.displayName || x.creatorName, "copyright", x.wikidataQid);
      for (const x of [{ creators: tm.subtitleCreators, editorsReviewers: tm.subtitleEditorsReviewers }, ...(tm.additionalSubtitles || [])]) {
        credit(x.creators, "subtitler", "subtitleeditor");
        credit(x.editorsReviewers, "reviewer", "subtitleeditor");
      }
    }
  }
  return [...all.values()].sort((x, y) => who(x.name).localeCompare(who(y.name)));
}

const CAMERA = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 5h3l1.2-2h4.6l1.2 2h3v8h-13z" fill="var(--orange)" stroke="currentColor" stroke-width="1.2"/><circle cx="8" cy="8.8" r="2.4" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>';

export function peoplePage(collections) {
  const list = directory(collections);
  // people with a page of their own; the rest are known only by a Commons username
  const ours = list.filter((p) => p.a);
  const commons = list.filter((p) => !p.a);
  const roleList = (r) => esc(roles(ROLE_ORDER.filter((x) => r.has(x))));
  const card = ({ a, name, roles: r }) => {
    const img = a.image ? `<img src="https://commons.wikimedia.org/wiki/Special:FilePath/${esc(encodeURIComponent(a.image))}?width=320" alt="" loading="lazy">` : '<span class="noimg"></span>';
    // a link of its own, so it sits outside the card's link
    const photo = a.image ? `<a class="shot" href="https://commons.wikimedia.org/wiki/File:${esc(encodeURIComponent(a.image.replaceAll(" ", "_")))}">${CAMERA}<span class="vh">${t("peoplePhoto", { by: "" })}</span>${esc([a.imageBy, a.imageLicence].filter(Boolean).join(" / "))}</a>` : "";
    return `<li><a href="${page(a.id + "/")}">${img}<strong>${esc(who(name))}</strong><span>${roleList(r)}</span></a>${photo}</li>`;
  };
  const body = `<div class="wrap collection">
<h1 class="display small">${t("navPeople")}</h1>
<p>${t("peopleIntro", { items: collections.flatMap((c) => c.sessions.flatMap((s) => s.items)).length, languages: collections.length, n: list.length })}</p>
<ul class="people">${ours.map(card).join("")}</ul>
${commons.length ? `<h2 class="sub">${t("peopleCommons")}</h2>
<p>${t("peopleCommonsIntro")}</p>
<ul class="commons-users">${commons.map(({ name, roles: r }) => `<li><a href="https://commons.wikimedia.org/wiki/User:${esc(encodeURIComponent(name.replaceAll(" ", "_")))}">${esc(name)}</a> (${roleList(r)})</li>`).join("")}</ul>` : ""}
</div>`;
  return shell({ title: title(raw("navPeople")), path: "people/", body, collections });
}

export function languagePage(v, languages, collections) {
  const name = lectName(v);
  const parent = languages.find((x) => x.id === v.parent);
  const children = languages.filter((x) => x.parent === v.id);
  const items = [...v.items, ...children.flatMap((x) => x.items)];
  const lists = [...v.wordlists, ...children.flatMap((x) => x.wordlists)];
  const speakers = [...new Set([...items.flatMap((it) => peopleOf(it.tome).filter((p) => p.roles.some((r) => SPEAKING.test(r)) || !p.roles.length).map((p) => p.name)), ...lists.map((w) => w.speaker)])];
  // what the archive holds is on the collection page; this page is about the language itself
  const cols = [...new Set([...items.map((it) => it.session.collection), ...lists.map((w) => w.collection)])];
  const held = (c) => [items.filter((it) => it.session.collection === c).length && itemCount(items.filter((it) => it.session.collection === c).length), lists.filter((w) => w.collection === c).length && t("wordListCount", { n: lists.filter((w) => w.collection === c).length })].filter(Boolean).join(", ");
  const body = `<div class="wrap collection">
<p class="crumbs"><a href="${page("")}#languages">${t("navLanguages")}</a>${parent ? ` / ${lectLink(parent, lectName(parent))}` : ""} / ${esc(name)}</p>
<div class="chead"><div><h1 class="display small">${esc(name)}</h1><p class="project">${t("level" + v.level.charAt(0).toUpperCase() + v.level.slice(1))}</p>${pid(v.id)}</div></div>
${fields([
  ["fieldOtherNames", esc([v.name !== name && v.name, ...(v.otherNames || [])].filter(Boolean).join(", "))],
  ["fieldVarietyOf", parent && lectLink(parent, lectName(parent))],
  ["fieldVarieties", children.map((x) => lectLink(x, lectName(x))).join(", ")],
  ["fieldSpeakers", speakers.map(personLink).join(", ")],
  ["fieldInArchive", cols.map((c) => `<a href="${page(c.iso + "/")}">${esc(langOf(c))}</a> (${held(c)})`).join("<br>")],
  ["fieldCodes", [v.iso && `ISO 639-3 ${esc(v.iso)}`, v.glottolog && `<a href="https://glottolog.org/resource/languoid/id/${esc(v.glottolog)}">Glottolog ${esc(v.glottolog)}</a>`, v.wikidata && `<a href="https://www.wikidata.org/wiki/${esc(v.wikidata)}">Wikidata ${esc(v.wikidata)}</a>`].filter(Boolean).join("<br>")],
  ["fieldMetadata", `<a href="${u(`${v.id}/${v.id}.json`)}">JSON</a>`],
])}
</div>`;
  return shell({ title: title(name), path: v.id + "/", body, collections });
}

function player(it) {
  const tm = it.tome;
  const c = it.session.collection;
  const src = mediaUrl(tm);
  const tracks = it.subtitles.map((s) => ({ src: u(`${it.session.id}/${it.id}.${s.language}.vtt`), lang: s.language.split("-")[0], label: trackLabel(s.language, c) }));
  if (!src) {
    const poster = posterUrl(tm);
    return `<div class="frame">${poster ? `<img src="${esc(poster)}" alt="" loading="lazy">` : ""}</div>`;
  }
  const audio = tm.fileType === "audio";
  if (audio && !tracks.length) return `<div class="sound"><audio controls preload="none" src="${esc(src)}"></audio></div>`;
  // audio with subtitles plays in the video frame so the cues show
  const poster = audio ? "" : `<img src="${esc(posterUrl(tm))}" alt="" loading="lazy">`;
  return `<div class="frame${audio ? " audio" : ""}">${poster}<button type="button" class="play" data-src="${esc(src)}" data-tracks="${esc(JSON.stringify(tracks))}">${t("play")}${mins(tm.duration) ? " " + mins(tm.duration) : ""}</button></div>
<button type="button" class="full" hidden>${t("fullScreen")}</button>`;
}

const withRoles = (list) => list.map((p) => {
  const shown = p.roles.filter((r) => !["participant", "credited"].includes(r.toLowerCase()));
  return `${personLink(p.name)}${shown.length ? ` (${esc(roles(shown))})` : ""}`;
}).join("<br>");

// who made a subtitle track, from the Tome record; Tome may store the track language as a code or a name
function subtitlers(tm, language, c) {
  const tracks = [{ language: tm.subtitleLanguage, creators: tm.subtitleCreators, editorsReviewers: tm.subtitleEditorsReviewers }, ...(tm.additionalSubtitles || [])];
  const users = new Set(Object.values(tm.timedTextAuthors || {}));
  const track = tracks.find((x) => x.language === language || x.language === trackLabel(language, c)) || {};
  return [track.creators, track.editorsReviewers].filter(Boolean).join(",").split(",").map((p) => p.trim()).filter(Boolean)
    .map((p) => p.replace(/ \(subtitler\)$/, "")).map((p) => (users.has(p.replace(/ \(editor\)$/, "")) ? raw("commonsUser", { name: p }) : p));
}

// an item repeats a session field only when its own value is different
const differs = (value, session) => (value && value !== session ? esc(value) : "");
// Baleswari, also called Balesoria
const variety = (tm, name = esc(varietyOf(tm.dialect || ""))) => [name, tm.dialectNames && t("alsoCalled", { names: esc(tm.dialectNames) })].filter(Boolean).join(", ");
const samePeople = (a, b) => JSON.stringify(a.map((p) => [p.name, [...p.roles].sort()])) === JSON.stringify(b.map((p) => [p.name, [...p.roles].sort()]));

// the parts an item shows on its session's page and on its own page
function itemParts(it) {
  const tm = it.tome;
  const s = it.session;
  const c = s.collection;
  const name = plain(tm.title);
  const ext = (tm.fileName?.split(".").pop() || tm.format || "").toLowerCase();
  const subtitleWhat = (x) => {
    const by = subtitlers(tm, x.language, c);
    const language = esc(trackLabel(x.language, c));
    return by.length ? t("subtitlesInBy", { language, names: esc(by.join(", ")) }) : t("subtitlesIn", { language });
  };
  const files = [
    ...(mediaUrl(tm) ? [{ id: `${it.id}/${ext}`, name: `${it.id}.${ext}`, what: t(tm.fileType === "audio" ? "sound" : "video"), href: mediaUrl(tm) }] : []),
    ...it.subtitles.map((x) => ({ id: `${it.id}/${x.language}/srt`, name: `${it.id}.${x.language}.srt`, what: subtitleWhat(x), href: u(`${s.id}/${it.id}.${x.language}.srt`) })),
  ];
  const vs = versions(it);
  const now = vs.some((v) => v.code === getLang() && (v.titleLang === v.code || v.descLang === v.code)) ? getLang() : "en";
  const each = (field, lang) => vs.map((v) => `<span lang="${v[lang]}" data-v="${v.code}"${v.code === now ? "" : " hidden"}>${esc(v[field])}</span>`).join("");
  return {
    name,
    title: vs.length > 1 ? each("title", "titleLang") : esc(titleOf(it)),
    picker: vs.length > 1 ? `<label class="textlang" hidden>${t("textIn")} <select>${vs.map((v) => `<option value="${v.code}"${v.code === now ? " selected" : ""}>${esc(versionName(v.code, c))}</option>`).join("")}</select></label>` : "",
    desc: tm.description ? `<p class="desc">${vs.length > 1 ? each("desc", "descLang") : esc(descOf(it))}</p>` : "",
    files: `<ul class="filelist">${files.map((f) => `<li><span class="fname">${esc(f.name)}</span><span class="fmeta">${f.what}</span>${pid(f.id)}<a class="get" href="${esc(f.href)}">${t("download")}</a></li>`).join("")}</ul>`,
    cite: citeItem(it),
    metadata: `<a href="${u(`${s.id}/${it.id}.json`)}">${t("tomeRecord")}</a><br><a href="${u(`${s.id}/${it.id}.dc.xml`)}">${t("dublinCore")}</a><br><a href="${u(`${s.id}/${it.id}.pdf`)}">${t("recordPdf")}</a>`,
  };
}

// IDs other bodies gave the recording; kept low in the left column
function externalIds(tm) {
  const rows = [["fieldIsrc", esc(isrcShown(isrcOf(tm)))]];
  return rows.some((r) => r[1]) ? `<div class="ext-ids"><h4>${t("externalIds")}</h4>${fields(rows)}</div>` : "";
}

function itemSection(it) {
  const tm = it.tome;
  const s = it.session;
  const c = s.collection;
  const x = itemParts(it);
  return `<article class="item" id="${it.id}"><div class="item-play">${player(it)}${externalIds(tm)}</div>
<div class="item-meta"><h3><a href="${page(it.id + "/")}">${x.title}</a></h3>
${x.picker}
${pid(it.id)}
${fields([
  ["fieldPartOf", `${t("session", { n: s.n })}, <code>${esc(arkName(s.id))}</code>`],
  ["fieldOtherTitles", [...(tm.extraTitles || []).filter((e) => e.langCode === c.iso).map((e) => e.text), ...(titleOf(it) !== x.name ? [x.name] : [])].map(esc).join("<br>")],
  ["fieldLanguage", isoOf(tm) && isoOf(tm) !== c.iso ? `${esc(tm.language)} (${esc(isoOf(tm))})` : ""],
  ["fieldVariety", tm.dialect !== s.variety ? variety(tm) : ""],
  ["fieldPeople", samePeople(peopleOf(tm), s.people) ? "" : withRoles(peopleOf(tm))],
  ["fieldPlace", tm.recordingPlace && tm.recordingPlace !== s.place ? esc(placeOf(tm.recordingPlace)) : ""],
  ["fieldRecorded", differs(tm.date || tm.year, s.date)],
  ["fieldRecordedBy", tm.recordist && tm.recordist !== s.recordist ? esc(who(tm.recordist)) : ""],
  ["fieldEditedBy", esc(tm.editor && who(tm.editor))],
  ["fieldReviewedBy", esc(tm.subtitleEditorsReviewers)],
  ["fieldEquipment", esc(tm.oralHistory?.recordingEquipment)],
  ["fieldLength", mins(tm.duration)],
  ["fieldLicence", esc(LICENCE[tm.license] || tm.license)],
  ["fieldDeposited", deposits(it)],
  ["fieldMetadata", x.metadata],
])}
${x.desc}
<h4>${t("files")}</h4>
${x.files}
${x.cite}
</div></article>`;
}

// one recording on its own: who and what in the band, the record beside the player
export function itemPage(it, collections) {
  const tm = it.tome;
  const s = it.session;
  const c = s.collection;
  const x = itemParts(it);
  const speakers = peopleOf(tm).filter((p) => p.roles.some((r) => /speak|sing|narrat|interviewee/i.test(r)));
  const lect = it.lect && it.lect !== c.lect ? lectLink(it.lect, lectName(it.lect)) : tm.dialect ? esc(varietyOf(tm.dialect)) : "";
  const face = s.portrait ? `<img class="view-face" src="${esc(s.portrait.src)}" alt="${esc(who(s.speakers[0]))}">` : "";
  const photo = s.portrait ? `<p class="view-credit">${t("creditsPhotoTop")} ${t("creditsPhoto", { of: esc(who(s.speakers[0])), by: esc(s.portrait.by.split(" / ").map(who).join(" / ")) })}</p>` : "";
  const place = tm.recordingPlace || s.places[0] || "";
  const spot = PLACES[place] && { ...PLACES[place], name: placeOf(place) };
  const body = `<div class="view-head"><div class="wrap${face ? " with-face" : ""}">${face}<div>
<p class="crumbs"><a href="${page("")}#languages">${t("navLanguages")}</a> / <a href="${page(c.iso + "/")}">${esc(langOf(c))}</a> / <a href="${page(s.id + "/")}">${t("session", { n: s.n })}</a></p>
<h1>${x.title}</h1>
<p class="view-by">${[(speakers.length ? speakers : s.speakers.map((name) => ({ name }))).map((p) => personLink(p.name)).join(", "), lect, esc(tm.date || tm.year || s.date || "")].filter(Boolean).join(" · ")}</p>
</div></div></div>
<div class="wrap view">
<div class="view-main">${player(it)}${x.picker}
${x.desc}
<details open><summary>${t("files")}</summary>${x.files}</details>
<details open><summary>${t("cite")}</summary>${x.cite}</details>
${externalIds(tm)}
</div>
<div class="view-side">
${pid(it.id)}
<details open><summary>${t("itemAbout")}</summary>
${fields([
  ["fieldLanguage", `<a href="${page(c.iso + "/")}">${esc(langOf(c))}</a> (${esc(isoOf(tm) || c.iso)})`],
  ["fieldVariety", tm.dialect ? variety(tm, lectLink(it.lect !== c.lect && it.lect, varietyOf(tm.dialect))) : ""],
  ["fieldPeople", withRoles(peopleOf(tm))],
  ["fieldPlace", esc(placeOf(tm.recordingPlace || s.place))],
  ["fieldRecorded", esc(tm.date || tm.year || s.date)],
  ["fieldRecordedBy", esc(who(tm.recordist || s.recordist || ""))],
  ["fieldEditedBy", esc(tm.editor && who(tm.editor))],
  ["fieldEquipment", esc(tm.oralHistory?.recordingEquipment)],
  ["fieldLength", mins(tm.duration)],
  ["fieldLicence", esc(LICENCE[tm.license] || tm.license)],
  ["fieldPartOf", `<a href="${page(s.id + "/")}">${t("session", { n: s.n })}</a>`],
  [s.projects.length > 1 ? "fieldProjects" : "fieldProject", s.projects.map(projectLink).join("<br>")],
  ["fieldDeposited", deposits(it)],
  ["fieldMetadata", x.metadata],
])}
</details>
${spot ? `<div id="spot" class="spot" aria-label="${esc(t("mapOf", { place: spot.name }))}"></div>` : ""}
${photo}
</div>
</div>`;
  return shell({ title: title(plain(titleOf(it)), langOf(c)), path: it.id + "/", body, collections, active: c.iso,
    ...(spot && { head: `<link rel="stylesheet" href="${LEAFLET}.css">\n`, script: `<script src="${LEAFLET}.js"></script>\n<script>var spot = ${JSON.stringify(spot)};</script>\n` }) });
}

export function sessionPage(s, collections) {
  const c = s.collection;
  const people = s.speakers;
  const session = t("session", { n: s.n });
  const body = `<div class="wrap collection">
<p class="crumbs"><a href="${page("")}#languages">${t("navLanguages")}</a> / <a href="${page(c.iso + "/")}">${esc(langOf(c))}</a>${s.variety ? ` / ${esc(varietyOf(s.variety))}` : ""} / ${session}</p>
<div class="chead"><div><h1 class="display small">${esc(names(people.map(who)))}</h1><p class="project">${esc([...s.projects.map(projectOf), s.variety ? varietyOf(s.variety) : langOf(c)].filter(Boolean).join(", "))}</p>${pid(s.id)}</div>${s.portrait ? `<img src="${esc(s.portrait.src)}" alt="${esc(who(people[0]))}">` : ""}</div>
${fields([
  ["fieldLanguage", `<a href="${page(c.iso + "/")}">${esc(langOf(c))}</a> (${c.iso})`],
  ["fieldVariety", s.variety && s.variety.split(", ").map((v) => lectLink(varietyLect(c, v), varietyOf(v))).join(", ")],
  ["fieldPeople", withRoles(s.people)],
  ["fieldPlace", (s.places.length ? s.places : [s.place]).map((p) => esc(placeOf(p))).join("<br>")],
  ["fieldRecorded", esc(s.date)],
  ["fieldRecordedBy", esc(s.recordists.map(who).join(", "))],
  [s.projects.length > 1 ? "fieldProjects" : "fieldProject", s.projects.map(projectLink).join("<br>")],
  ["fieldItems", String(s.items.length)],
])}
<h2 class="sub">${t("items")}</h2>
<div class="items">${s.items.map(itemSection).join("\n")}</div>
${credits([s.portrait && { ...s.portrait, of: who(people[0]) }])}
</div>`;
  return shell({ title: title(`${names(people.map(who))}, ${langOf(c)}`), path: s.id + "/", body, collections, active: c.iso });
}

export function wordlistPage(w, collections) {
  const c = w.collection;
  const body = `<div class="wrap collection">
<p class="crumbs"><a href="${page("")}#languages">${t("navLanguages")}</a> / <a href="${page(c.iso + "/")}">${esc(langOf(c))}</a> / ${t("wordLists")}</p>
<div class="chead"><div><h1 class="display small">${esc(dt(`${w.id}.title`, w.title))}</h1><p class="project">${esc(who(w.speaker))}</p>${pid(w.id)}</div></div>
<div class="two">
${fields([
  ["fieldLanguage", `<a href="${page(c.iso + "/")}">${esc(langOf(c))}</a> (${c.iso})`],
  ["fieldVariety", esc(w.dialect && varietyOf(w.dialect))],
  ["fieldSpeaker", esc(who(w.speaker))],
  ["fieldRecorded", esc(w.date)],
  ["fieldRecordedBy", esc(w.recordist && who(w.recordist))],
  ["fieldRecordedWith", esc(w.tool)],
  ["fieldWords", w.words.length.toLocaleString("en-IN")],
  ["fieldLicence", esc(LICENCE[w.license] || w.license)],
  ["fieldDeposited", (w.deposits || []).map((d) => `<a href="${esc(d.url)}">${esc(d.label)}</a>${d.id ? ` (${esc(d.id)})` : ""}`).join("<br>")],
  ["fieldDownload", `<a href="${u(`${w.id}/${w.id}.csv`)}">${esc(w.id)}.csv</a>`],
])}
${citeBox(`${w.speaker}. ${w.title}. ${c.language} [${c.iso}]. ${site()}. ${arkUrl(w.id)}`)}
</div>
${w.description ? `<p class="desc">${esc(dt(`${w.id}.description`, w.description))}</p>` : ""}
<h2 class="sub">${t("fieldWords")}</h2>
<div class="words" data-src="${u(`${w.id}/words.json`)}" data-id="${esc(arkName(w.id))}" data-url="${arkUrl(w.id)}">
<label for="find">${t("findWord")}</label>
<input id="find" type="search" autocomplete="off" spellcheck="false">
<p class="words-count" aria-live="polite">${t("wordsLoading")}</p>
<ol class="wordrows"></ol>
<div class="pager"><button type="button" class="prev">${t("previous")}</button><button type="button" class="next">${t("next")}</button></div>
<audio class="sayer" preload="none"></audio>
</div>
</div>`;
  return shell({ title: title(dt(`${w.id}.title`, w.title)), path: w.id + "/", body, collections, active: c.iso });
}

export function aboutPage(collections) {
  const sessions = collections.flatMap((c) => c.sessions);
  const items = sessions.flatMap((s) => s.items);
  const subtitles = items.reduce((n, it) => n + it.subtitles.length, 0);
  const words = collections.flatMap((c) => c.wordlists).reduce((n, w) => n + w.words.length, 0);
  const body = `<div class="wrap prose">
<h1 class="display small">${t("aboutTitle")}</h1>
<p>${t("aboutIntro", { n: collections.length })}</p>
<h2>${t("aboutArrangedTitle")}</h2>
<p>${t("aboutArranged")}</p>
<p>${t("aboutCounts", { sessions: sessions.length, items: items.length, subtitles, words: words.toLocaleString("en-GB") })}</p>
<h2>${t("aboutIdsTitle")}</h2>
<p>${t("aboutIds", { example: "<code>ark:15056/osa-juy001</code>" })}</p>
<h2>${t("aboutDepositsTitle")}</h2>
<p>${t("aboutDeposits")}</p>
<h2>${t("aboutRecordsTitle")}</h2>
<p>${t("aboutRecords", { tome: '<a href="https://tome.toolforge.org/">Tome</a>', data: `<a href="${page("data/")}">${t("aboutDataLink")}</a>` })}</p>
<h2>${t("aboutEditTitle")}</h2>
<p>${t("aboutEdit", { guide: `<a href="https://github.com/OpenSpeaks/archives.theofdn.org/blob/main/CONTRIBUTING.md">${t("aboutGuideLink")}</a>` })}</p>
<h2 id="reuse">${t("aboutReuseTitle")}</h2>
<p>${t("aboutReuse", { contact: `<a href="https://github.com/OpenSpeaks/archives.theofdn.org/issues">${t("aboutContactLink")}</a>` })}</p>
</div>`;
  return shell({ title: title(raw("navAbout")), path: "about/", body, collections });
}

// theofdn.org sends ids it has no page for here, as /ark/#<id>
export function arkPage(collections) {
  const body = `<div class="wrap prose">
<h1 class="display small">${t("arkTitle")}</h1>
<p class="ark-note" aria-live="polite">${t("arkLooking")}</p>
</div>`;
  const script = `<script>
(function () {
  var id = decodeURIComponent(location.hash.slice(1)), note = document.querySelector(".ark-note");
  var word = /^([a-z]{3}-w\\d+)-(\\d+)$/.exec(id);
  if (word) return location.replace("${u("")}" + word[1] + "/#" + Number(word[2]));
  fetch("${u("ark.json")}").then(function (r) { return r.json(); }).then(function (d) {
    if (d.targets[id]) location.replace(d.targets[id]);
    else note.textContent = ${JSON.stringify(lookup("arkMissing"))}.replace("{id}", id || "?");
  });
})();
</script>
`;
  return shell({ title: title(raw("arkHeading")), path: null, body, collections, script });
}

const CROSSWALK = JSON.parse(readFileSync(join(ROOT, "schema", "crosswalk.json"), "utf8"));
const CROSSWALK_COLS = ["field", "meaning", "dc", "csv", "bibtex"];

export const crosswalkCsv = () => [CROSSWALK_COLS, ...CROSSWALK.map((r) => CROSSWALK_COLS.map((k) => r[k]))]
  .map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n") + "\n";

export function dataPage(collections, total) {
  const files = [
    ["dataTome", "records.json", "dataTomeAbout"],
    ["dataDublinCore", "dublin-core.xml", "dataDublinCoreAbout"],
    ["dataSpreadsheet", "records.csv", "dataSpreadsheetAbout"],
    ["dataBibtex", "records.bib", "dataBibtexAbout"],
    ["dataAuthority", "authority.json", "dataAuthorityAbout"],
    ["dataCrosswalk", "crosswalk.csv", "dataCrosswalkAbout"],
  ];
  const body = `<div class="wrap prose">
<h1 class="display small">${t("dataTitle")}</h1>
<p>${t("dataIntro", { n: total })}</p>
<h2>${t("dataDownloads")}</h2>
${fields(files.map(([k, f, about]) => [k, `<a href="${u("data/" + f)}"${f.endsWith(".bib") || f.endsWith(".csv") ? " download" : ""}>${f}</a><br>${t(about)}`]))}
<p>${t("dataEach")}</p>
<h2>${t("dataLevelsTitle")}</h2>
<p>${t("dataLevels")}</p>
<h2 id="ids">${t("dataIdsTitle")}</h2>
<p>${t("dataIds", { example: `<code>ark:${ARK_NAAN}/${ARK_SHOULDER}</code>` })}</p>
<p>${t("dataIdsElsewhere")}</p><p>${t("dataReconcile", { url: `<code>${SITE_URL}reconcile</code>` })}</p>
<h2 id="fields">${t("dataFieldsTitle")}</h2>
<p>${t("dataFieldsIntro", { link: `<a href="https://tome.toolforge.org/">Tome</a>`, schema: `<a href="https://github.com/OpenSpeaks/archives.theofdn.org/blob/main/schema/tome.json">schema/tome.json</a>` })}</p>
</div>
<div class="wrap table-wrap"><table class="crosswalk">
<thead><tr>${["dataColField", "dataColMeaning", "dataColDc", "dataColCsv", "dataColBibtex"].map((k) => `<th scope="col">${t(k)}</th>`).join("")}</tr></thead>
<tbody>${CROSSWALK.map((r) => `<tr><th scope="row"><code>${esc(r.field)}</code></th><td>${esc(r.meaning)}</td><td>${esc(r.dc)}</td><td>${esc(r.csv)}</td><td>${esc(r.bibtex)}</td></tr>`).join("\n")}</tbody>
</table></div>
<div class="wrap prose">
<p>${t("dataReuse", { link: `<a href="${page("about/")}#reuse">${t("dataReuseLink")}</a>` })}</p>
</div>`;
  return shell({ title: title(raw("navData")), path: "data/", body, collections });
}

export function csvRows(items) {
  const cols = ["id", "ark", "session", "title", "language", "languageISO", "dialect", "people", "recordingPlace", "date", "recordist", "fileType", "duration", "license", "subtitles"];
  const q = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const rows = items.map((it) => {
    const tm = it.tome;
    return [it.id, arkName(it.id), it.session.id, plain(tm.title), tm.language, isoOf(tm), tm.dialect, names(peopleOf(tm).map((p) => p.name)), tm.recordingPlace, tm.date || tm.year, tm.recordist, tm.fileType, tm.duration, tm.license, it.subtitles.map((s) => s.language).join(" ")].map(q).join(",");
  });
  return [cols.join(","), ...rows].join("\n") + "\n";
}

// full date in words; a month or year alone stays a month or year
function longDate(d) {
  const [y, m, day] = d.split("-").map(Number);
  const opts = { year: "numeric", ...(m && { month: "long" }), ...(day && { day: "numeric" }), timeZone: "UTC" };
  return new Date(Date.UTC(y, (m || 1) - 1, day || 1)).toLocaleDateString("en-GB", opts);
}
const when = (d) => `<time datetime="${esc(d)}">${longDate(d)}</time>`;

const dayMonth = (d) => (d.length > 4 ? longDate(d).replace(/ \d{4}$/, "") : "");

// a BibTeX entry, or a post made to look like one
function pubRow(e) {
  const authors = people(e.author);
  const editors = people(e.editor);
  const who = authors.length ? esc(names(authors)) : editors.length ? t("pubEdited", { names: esc(names(editors)) }) : "";
  const venue = [e.eventtitle || e.journal || e.booktitle || e.howpublished || e.publisher, e.number && `no. ${e.number}`].filter(Boolean).join(", ");
  const href = e.doi ? `https://doi.org/${e.doi}` : e.url;
  const extra = (e.links || "").split(";").map((l) => l.split("|").map((x) => x.trim())).filter((l) => l[1]);
  const links = [["PDF", e.pdf], ["Video", e.video], ["Slides", e.slides], ...extra].filter((l) => l[1]).map(([label, url]) => `<a href="${esc(url)}">${esc(label)}</a>`).join("");
  const d = dateOf(e);
  const [, yt, start] = (e.video || "").match(/youtube\.com\/watch\?v=([\w-]{11})(?:&t=(\d+))?/) || [];
  // nothing loads from YouTube until someone presses play
  const player = yt ? `<button class="yt" type="button" data-yt="${yt}${start ? `?start=${start}` : ""}" aria-label="${esc(t("pubPlay", { title: e.title }))}"><img src="https://i.ytimg.com/vi/${yt}/hqdefault.jpg" alt="" loading="lazy" width="480" height="360"></button>` : "";
  return `<li><time datetime="${esc(d)}">${dayMonth(d)}</time><div><a class="ptitle" href="${esc(href)}">${esc(e.title)}</a>
<p class="pmeta">${[esc(venue), who].filter(Boolean).join(" · ")}</p>${e.note ? `<p class="pnote">${esc(e.note)}</p>` : ""}${player}${links ? `<p class="plinks">${links}</p>` : ""}</div></li>`;
}

// newest year first, newest entry first inside it
function byYear(entries) {
  const sorted = [...entries].sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
  const years = [...new Set(sorted.map((e) => dateOf(e).slice(0, 4)))];
  return years.map((y) => `<h3 class="year">${y}</h3>\n<ol class="publist">${sorted.filter((e) => dateOf(e).startsWith(y)).map(pubRow).join("\n")}</ol>`).join("\n");
}

export const PUB_SECTIONS = [["books", "pubBooks", "books-and-papers"], ["talks", "pubTalks", "talks"], ["writing", "pubWriting", "writing"], ["coverage", "pubCoverage", "coverage"]];

export function publicationsPage(sections, posts, collections) {
  const en = getLang() === "en" ? "" : ' lang="en"';
  const blog = posts.map((p) => ({ title: p.title, date: p.date, url: u(`blog/${p.slug}/`), author: p.authors.map((a) => `{${a}}`).join(" and "), note: p.summary }));
  const all = [...(blog.length ? [["blog", "pubBlog", blog]] : []), ...sections.filter((s) => s[2].length)];
  const body = `<div class="wrap pubs">
<h1 class="display small">${t("pubTitle")}</h1>
<p class="lede">${t("pubIntro")}</p>
<nav class="pubjump" aria-label="${t("pubJump")}">${all.map(([id, key]) => `<a href="#${id}">${t(key)}</a>`).join("")}</nav>
${all.map(([id, key, list]) => `<section id="${id}" aria-labelledby="${id}-h"><h2 class="sub" id="${id}-h">${t(key)}</h2>${id === "blog" ? `<p class="feed"><a href="${u("blog/feed.xml")}">${t("pubFeed")}</a></p>` : ""}
<div${en}>${byYear(list)}</div></section>`).join("\n")}
</div>`;
  return shell({ title: title(raw("navPublications")), path: "publications/", body, collections });
}

export function postPage(p, collections) {
  const url = u(`blog/${p.slug}/`);
  const cite = `${names(p.authors)}. ${longDate(p.date)}. "${p.title}". ${site()}. ${new URL(url, SITE_URL).href}`;
  const body = `<div class="wrap prose post">
<p class="crumbs"><a href="${page("publications/")}">${t("navPublications")}</a> / <a href="${page("publications/")}#blog">${t("pubBlog")}</a></p>
<article>
<h1 class="display small">${esc(p.title)}</h1>
<p class="byline">${p.authors.length ? t("postBy", { names: esc(names(p.authors)) }) + " · " : ""}${when(p.date)}</p>
${p.html}
</article>
${citeBox(cite)}
</div>`;
  return shell({ title: title(p.title), path: null, body, collections });
}

export function feed(posts) {
  const x = (s) => esc(s).replace(/'/g, "&apos;");
  const at = (p) => new URL(u(`blog/${p.slug}/`), SITE_URL).href;
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
<title>${x(site())}</title>
<id>${new URL(u("blog/"), SITE_URL).href}</id>
<link href="${new URL(u("publications/"), SITE_URL).href}"/>
<updated>${posts[0] ? posts[0].date + "T00:00:00Z" : ""}</updated>
${posts.map((p) => `<entry><title>${x(p.title)}</title><id>${at(p)}</id><link href="${at(p)}"/><updated>${p.date}T00:00:00Z</updated>${p.authors.map((a) => `<author><name>${x(a)}</name></author>`).join("")}<summary>${x(p.summary)}</summary><content type="html">${x(p.html)}</content></entry>`).join("\n")}
</feed>
`;
}
