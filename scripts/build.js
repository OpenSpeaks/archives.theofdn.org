#!/usr/bin/env node
// Builds dist/: home, a page per collection and per session in each language, and the data downloads
import { readdirSync, readFileSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { ROOT, DATA_DIR, OUT_DIR, STATIC_DIR, SITE_URL, ARK_SHOULDER } from "./config.js";
import { mediaUrl, plain } from "./records.js";
import { load } from "./records.js";
import { dublinCore } from "./dublin-core.js";
import { createHash } from "node:crypto";
import { LANGS, setLang, prefix } from "./strings.js";
import { loadAuthorities, linkRecords } from "./authority.js";
import { citations } from "./cite.js";
import { setPersonOf, personPage, peoplePage, languagePage, home, collectionPage, sessionPage, itemPage, wordlistPage, aboutPage, dataPage, arkPage, publicationsPage, postPage, feed, csvRows, crosswalkCsv, pins, PUB_SECTIONS } from "./pages.js";
import { loadPosts } from "./posts.js";
const POSTS_DIR = join(ROOT, "posts");
import { loadBib } from "./bibtex.js";
import { dataStrings } from "./data-strings.js";
import { syncStrings } from "./sync-strings.js";
import { applyEnEdits } from "./en-edits.js";
import { browser, cachedPdf, pruneCache } from "./record-pdf.js";

const pages = [];
function write(rel, content) {
  if (rel.endsWith("index.html")) pages.push(rel.slice(0, -10));
  const full = join(OUT_DIR, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

// browsers only take WebVTT for <track>
function toVtt(srt) {
  return "WEBVTT\n\n" + srt.replace(/\r/g, "").replace(/(\d\d:\d\d:\d\d),(\d\d\d)/g, "$1.$2");
}

const oldEn = applyEnEdits(ROOT, DATA_DIR);
const { collections: all, items, errors } = load(DATA_DIR);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
const auth = loadAuthorities();
if (auth.errors.length) {
  console.error(auth.errors.join("\n"));
  process.exit(1);
}
const posts = loadPosts();
const publications = PUB_SECTIONS.map(([id, key, file]) => [id, key, loadBib(file)]);
const collections = all.filter((c) => c.sessions.length).sort((a, b) => a.language.localeCompare(b.language));
const personOf = linkRecords(collections, auth);
setPersonOf(personOf);
// a session without its own photo shows its first speaker's photo from Wikidata, as pages name that speaker
for (const s of collections.flatMap((c) => c.sessions)) {
  const a = s.portrait ? null : personOf(s.speakers[0]);
  if (a?.image) s.portrait = { src: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(a.image)}?width=500`, by: a.imageBy, wikidata: true };
}

rmSync(OUT_DIR, { recursive: true, force: true });
for (const name of readdirSync(STATIC_DIR)) write(name, readFileSync(join(STATIC_DIR, name)));

// the English names and record text, for translating with Localise
const dataDir = join(ROOT, "strings", "data");
const en = dataStrings(collections);
writeFileSync(join(dataDir, "en.json"), JSON.stringify(en, null, 2) + "\n");
await syncStrings(dataDir, oldEn, en);


// the two-letter folder Commons keeps a file in, from the md5 of its name
const folder = (name) => createHash("md5").update(name.replaceAll(" ", "_")).digest("hex").slice(0, 2);

// pages in every language; records, subtitles and downloads once, at the root
for (const lang of LANGS) {
  setLang(lang);
  const at = prefix(lang);
  write(at + "index.html", home(collections, pins(collections)));
  write(at + "about/index.html", aboutPage(collections));
  write(at + "people/index.html", peoplePage(collections));
  write(at + "data/index.html", dataPage(collections, items.length));
  write(at + "publications/index.html", publicationsPage(publications, posts, collections));
  for (const a of auth.people) write(`${at}${a.id}/index.html`, personPage(a, collections));
  for (const v of auth.languages) write(`${at}${v.id}/index.html`, languagePage(v, auth.languages, collections));
  for (const c of collections) {
    write(`${at}${c.iso}/index.html`, collectionPage(c, collections));
    for (const w of c.wordlists) write(`${at}${w.id}/index.html`, wordlistPage(w, collections));
    for (const s of c.sessions) write(`${at}${s.id}/index.html`, sessionPage(s, collections));
    for (const s of c.sessions) for (const it of s.items) write(`${at}${it.id}/index.html`, itemPage(it, collections));
  }
}
setLang("en");
for (const a of [...auth.people, ...auth.languages]) write(`${a.id}/${a.id}.json`, readFileSync(join(ROOT, "authority", a.id + ".json")));
write("data/authority.json", JSON.stringify(Object.fromEntries([...auth.people, ...auth.languages].map(({ items, wordlists, ...a }) => [a.id, a])), null, 2) + "\n");
write("ark/index.html", arkPage(collections));
for (const p of posts) write(`blog/${p.slug}/index.html`, postPage(p, collections));
if (existsSync(POSTS_DIR)) for (const f of readdirSync(POSTS_DIR)) if (!f.endsWith(".md")) write(`blog/${f}`, readFileSync(join(POSTS_DIR, f)));
if (posts.length) write("blog/feed.xml", feed(posts));

for (const c of collections) {
  for (const w of c.wordlists) {
    write(`${w.id}/words.json`, JSON.stringify(w.words.map((x) => [x.n, x.word, x.file, folder(x.file)])));
    write(`${w.id}/${w.id}.csv`, readFileSync(join(DATA_DIR, c.iso, "words", `${w.key}.csv`)));
  }
  for (const s of c.sessions) {
    for (const it of s.items) {
      write(`${s.id}/${it.id}.json`, it.raw);
      write(`${s.id}/${it.id}.dc.xml`, dublinCore(it));
      write(`${s.id}/${it.id}.bib`, citations(it).bibtex);
      if (browser) cachedPdf(it, join(OUT_DIR, s.id, `${it.id}.pdf`));
      for (const sub of it.subtitles) {
        write(`${s.id}/${sub.file}`, sub.text);
        write(`${s.id}/${it.id}.${sub.language}.vtt`, toVtt(sub.text));
      }
    }
  }
}

// every id and where it leads; theofdn.org reads this to forward ark:15056/osa-*
const ark = {};
const at = (path) => SITE_URL + path;
for (const a of [...auth.people, ...auth.languages]) {
  ark[a.id] = at(`${a.id}/`);
  ark[`${a.id}/json`] = at(`${a.id}/${a.id}.json`);
}
for (const c of collections) {
  ark[c.iso] = at(`${c.iso}/`);
  for (const x of c.extras) ark[x.id] = x.url;
  for (const w of c.wordlists) {
    ark[w.id] = at(`${w.id}/`);
  }
  for (const s of c.sessions) {
    ark[s.id] = at(`${s.id}/`);
    for (const it of s.items) {
      ark[it.id] = at(`${s.id}/#${it.id}`);
      const ext = (it.tome.fileName?.split(".").pop() || it.tome.format || "").toLowerCase();
      if (mediaUrl(it.tome)) ark[`${it.id}/${ext}`] = mediaUrl(it.tome);
      for (const sub of it.subtitles) ark[`${it.id}/${sub.language}/srt`] = at(`${s.id}/${sub.file}`);
    }
  }
}
write("ark.json", JSON.stringify({ shoulder: ARK_SHOULDER, targets: ark }) + "\n");

// names for the OpenRefine reconciliation service in worker/
const names = [
  ...auth.people.map((a) => ({ id: a.id, type: "person", name: a.name, alternates: a.otherNames, description: a.description })),
  ...auth.languages.map((v) => ({ id: v.id, type: "language", name: v.name, alternates: [...v.otherNames, v.iso, v.glottolog].filter(Boolean), description: v.level })),
];
for (const c of collections) {
  names.push({ id: c.iso, type: "collection", name: c.language, alternates: [c.iso], description: c.place });
  for (const w of c.wordlists) names.push({ id: w.id, type: "wordlist", name: w.title, alternates: [], description: [w.speaker, w.date].filter(Boolean).join(", ") });
  for (const s of c.sessions) {
    names.push({ id: s.id, type: "session", name: `${c.language} session ${s.n}`, alternates: [s.speakers.join(", ")], description: [s.speakers.join(", "), s.date, s.place].filter(Boolean).join("; ") });
    for (const it of s.items) names.push({ id: it.id, type: "item", name: plain(it.tome.title), alternates: (it.tome.extraTitles || []).map((x) => x.text).filter(Boolean), description: `${c.language}, ${s.date}` });
  }
}
write("data/names.json", JSON.stringify(names) + "\n");

write("data/records.json", JSON.stringify(Object.fromEntries(items.map((it) => [it.id, it.tome])), null, 2) + "\n");
write("data/records.csv", csvRows(items));
write("data/crosswalk.csv", crosswalkCsv());
write("data/records.bib", items.map((it) => citations(it).bibtex).join("\n"));
const dc = items.map((it) => dublinCore(it).replace(/^<\?xml[^>]*>\n/, "").replace(/^/gm, "  ").trimEnd());
write("data/dublin-core.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<records>\n${dc.join("\n")}\n</records>\n`);

// search engines and web archives in, model-training crawlers out
const trainers = ["GPTBot", "ClaudeBot", "anthropic-ai", "CCBot", "Google-Extended", "Applebot-Extended", "Bytespider", "Meta-ExternalAgent", "FacebookBot", "cohere-ai", "cohere-training-data-crawler", "Amazonbot", "PerplexityBot", "Diffbot", "Omgilibot", "ImagesiftBot", "Timpibot", "AI2Bot"];
write("robots.txt", `# The recordings here hold the knowledge of Indigenous and other language communities.
# Search engines and web archives are welcome.
# Before using anything here for machine learning, contact us first:
# ${SITE_URL}about/#reuse

${trainers.map((b) => `User-agent: ${b}\nDisallow: /\n`).join("\n")}
User-agent: *
Allow: /

Sitemap: ${SITE_URL}sitemap.xml
`);
write(".well-known/tdmrep.json", JSON.stringify([{ location: "/*", "tdm-reservation": 1, "tdm-policy": `${SITE_URL}about/#reuse` }], null, 2) + "\n");
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${SITE_URL}${p}</loc></url>`).join("\n")}
</urlset>
`);

if (browser) pruneCache();
else console.warn("No Chrome, Brave or Chromium found, so no record PDFs.");
const subs = items.reduce((n, it) => n + it.subtitles.length, 0);
console.log(`Built ${collections.length} collections, ${collections.reduce((n, c) => n + c.sessions.length, 0)} sessions, ${items.length} items, ${subs} subtitle files.`);
