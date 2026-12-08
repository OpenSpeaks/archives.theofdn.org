// npm run elar <session id> [folder]: a session as an ELAR bundle (OPEX with IMDI 3.0 elar), in place of a lameta export
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, statSync, readdirSync, constants } from "node:fs";
import { join, resolve, extname } from "node:path";
import { createInterface } from "node:readline/promises";
import { ROOT, DATA_DIR, arkUrl } from "./config.js";
import { load, peopleOf, plain, isoOf } from "./records.js";
import { dublinCore } from "./dublin-core.js";
import { browser, recordPdf } from "./record-pdf.js";
import { loadAuthorities } from "./authority.js";

const INCOMING = resolve(process.env.OSA_INCOMING || join(ROOT, "..", "incoming"));
const ELAR_FILE = join(DATA_DIR, "elar.json");
const ELAR = JSON.parse(readFileSync(ELAR_FILE, "utf8"));
ELAR.people ||= {};
const OSA_ID = new Map(loadAuthorities().people.flatMap((a) => [[a.wikidata, a.id], [a.name, a.id]]).filter(([k]) => k));
const VERSION = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;

const x = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
const V = (list) => `Link="http://www.mpi.nl/IMDI/Schema/${list}.xml"`;
const ISO3 = { en: "eng", hi: "hin", or: "ori", ne: "nep", bn: "ben", ml: "mal", ta: "tam", te: "tel", kn: "kan", mr: "mar", gu: "guj", pa: "pan", ur: "urd", si: "sin", as: "asm" };
const iso3 = (code) => ISO3[code] || code;
const CONTINENT = { India: "Asia", Nepal: "Asia", "Sri Lanka": "Asia", Bangladesh: "Asia", Pakistan: "Asia", Bhutan: "Asia", Ghana: "Africa", Mali: "Africa", Nigeria: "Africa" };
// Tome roles in lameta's words
const ROLE = { interviewee: "Participant", speaker: "Speaker", participant: "Participant", interviewer: "Interviewer", recordist: "Recorder", cinematographer: "Recorder", editor: "Editor", producer: "Producer", director: "Director", reviewer: "Consultant", advisor: "Consultant", subtitler: "Translator", translator: "Translator", transcriber: "Transcriber", copyright: "Copyright holder" };
const MIME = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".wav": "audio/x-wav", ".mp3": "audio/mpeg", ".pdf": "application/pdf", ".jpg": "image/jpeg" };

function size(file) {
  const b = statSync(file).size;
  return b >= 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`;
}

// O open, S on request to ELAR staff (consent)
const access = (level) => `<Access><Availability>${level}</Availability><Date/><Owner/><Publisher/><Contact/><Description/></Access>`;

function people(items) {
  const seen = new Map();
  const add = (name, role, more = {}) => {
    if (!seen.has(name)) seen.set(name, { name, roles: new Set(), ...more });
    if (role) seen.get(name).roles.add(role);
  };
  for (const it of items) {
    for (const p of peopleOf(it.tome)) {
      add(p.name, null, { qid: p.qid, gender: (it.tome.people || []).find((q) => q.name === p.name)?.gender });
      for (const r of p.roles) if (ROLE[r]) add(p.name, ROLE[r]);
    }
    // subtitle credits are written "Kimmi Pal (subtitler), Bhawani Pal (advisor)"
    const credits = [it.tome.subtitleCreators, it.tome.subtitleEditorsReviewers, ...(it.tome.additionalSubtitles || []).flatMap((t) => [t.creators, t.editorsReviewers])].filter(Boolean).join(",");
    for (const m of credits.matchAll(/([^,(]+)\((\w+)\)/g)) add(m[1].trim(), ROLE[m[2]] || m[2].charAt(0).toUpperCase() + m[2].slice(1));
  }
  add(ELAR.depositor, "Depositor");
  return [...seen.values()];
}

// what lameta keeps about a person and OSA doesn't; asked once, kept in data/elar.json
const QUESTIONS = [
  ["languages", "Languages, ISO 639-3 codes with * on the first language (rnp*, hin)"],
  ["ethnicGroup", "Ethnic group"],
  ["born", "Year of birth, or a range such as 1957/1966"],
  ["education", "Education"],
  ["occupation", "Main occupation"],
  ["description", "One or two sentences about them"],
];

async function ask(list) {
  const todo = list.filter((p) => QUESTIONS.some(([k]) => !(k in (ELAR.people[p.name] || {}))));
  if (!todo.length) return;
  if (!process.stdin.isTTY) {
    console.log(`Details not yet given for ${todo.map((p) => p.name).join(", ")}; run this in Terminal to answer. Left empty for now.`);
    return;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  console.log("Return leaves a field empty; it won't be asked again.");
  for (const p of todo) {
    console.log(`\n${p.name} (${[...p.roles].join(", ")})`);
    const d = (ELAR.people[p.name] ||= {});
    for (const [k, q] of QUESTIONS) if (!(k in d)) d[k] = (await rl.question(`  ${q}: `)).trim();
    writeFileSync(ELAR_FILE, JSON.stringify(ELAR, null, 2) + "\n");
  }
  rl.close();
}

const langName = (code, c) => (code === c.iso ? c.language : new Intl.DisplayNames(["en"], { type: "language" }).of(code) || code);

function actors(list, c, date) {
  return list.flatMap((p) => {
    const d = ELAR.people[p.name] || {};
    const langs = String(d.languages || "").split(",").map((l) => l.trim()).filter(Boolean);
    // a birth range 1957/1966 gives an age range at the recording, 53/62
    const years = String(d.born || "").split("/").filter((y) => /^\d{4}$/.test(y));
    const at = Number(date.slice(0, 4));
    const age = years.length && at ? years.map((y) => at - Number(y)).sort((a, b) => a - b).join("/") : "Unspecified";
    return [...p.roles].map((role) => `<Actor>
<Role ${V("Actor-Role")} Type="OpenVocabulary">${x(role)}</Role>
<Name>${x(p.name)}</Name><FullName>${x(p.name)}</FullName><Code/><FamilySocialRole/>
<Languages>${langs.map((l) => `<Language><Id>ISO639-3:${x(l.replace("*", ""))}</Id><Name ${V("MPI-Languages")}>${x(langName(l.replace("*", ""), c))}</Name><PrimaryLanguage Type="ClosedVocabulary" ${V("Boolean")}>${l.endsWith("*")}</PrimaryLanguage></Language>`).join("")}</Languages>
<EthnicGroup>${x(d.ethnicGroup)}</EthnicGroup>
<Age>${age}</Age><BirthDate>${years.length === 1 ? years[0] : "Unspecified"}</BirthDate>
<Sex ${V("Actor-Sex")} Type="ClosedVocabulary">${p.gender === "female" ? "Female" : p.gender === "male" ? "Male" : "Unspecified"}</Sex>
<Education>${x(d.education)}</Education><Anonymized>false</Anonymized>
<Keys>${d.occupation ? `<Key Name="Primaryoccupation">${x(d.occupation)}</Key>` : ""}${OSA_ID.get(p.qid) || OSA_ID.get(p.name) ? `<Key Name="OSA ID">${arkUrl(OSA_ID.get(p.qid) || OSA_ID.get(p.name))}</Key>` : ""}${p.qid ? `<Key Name="Wikidata">https://www.wikidata.org/wiki/${x(p.qid)}</Key>` : ""}</Keys>
${d.description ? `<Description LanguageId="ISO639-3:eng">${x(d.description)}</Description>` : ""}
</Actor>`);
  }).join("\n");
}

function opex({ name, title, desc, s, items, files, level }) {
  const c = s.collection;
  const first = items[0].tome;
  const place = [...new Set(items.map((it) => it.tome.recordingPlace).filter(Boolean))].join("; ") || s.place;
  const date = [...new Set(items.map((it) => it.tome.date || it.tome.year).filter(Boolean))].sort()[0] || "Unspecified";
  const parts = place.split(",").map((p) => p.trim());
  const country = first.country || parts[parts.length - 1] || "";
  const region = parts.length > 2 ? parts[parts.length - 2] : "";
  const topics = [...new Set(items.flatMap((it) => String(it.tome.topic || "").split(",").map((t) => t.trim()).filter(Boolean)))];
  const genre = first.genre ? first.genre.charAt(0).toUpperCase() + first.genre.slice(1) : "Unspecified";
  const work = [...new Set(items.flatMap((it) => it.subtitles.map((t) => t.language)).filter((l) => l !== c.iso))];
  // IMDI wants every MediaFile before the written ones
  const resources = [...files.filter((f) => f.media), ...files.filter((f) => !f.media)].map((f) => f.media
    ? `<MediaFile><ResourceLink ArchiveHandle="">${x(name)}/${x(f.name)}</ResourceLink>
<Type ${V("MediaFile-Type")} Type="OpenVocabulary">${f.type}</Type>
<Format Link="https://www.mpi.nl/IMDI/Schema/MediaFile-Format.xml" Type="OpenVocabulary">${f.mime}</Format>
<Size>${f.size}</Size><Quality>Unspecified</Quality><RecordingConditions/>
<TimePosition><Start>Unspecified</Start><End>Unspecified</End></TimePosition>
${access(level)}<Keys/></MediaFile>`
    : `<WrittenResource><ResourceLink ArchiveHandle="">${x(name)}/${x(f.name)}</ResourceLink><MediaResourceLink>${f.of ? `${x(name)}/${x(f.of)}` : ""}</MediaResourceLink><Date/>
<Type Link="http://www.mpi.nl/IMDI/Schema/WrittenResource-Type.xml" Type="OpenVocabulary">${f.type}</Type><SubType/>
<Format Link="https://www.mpi.nl/IMDI/Schema/WrittenResource-Format.xml" Type="OpenVocabulary">${f.mime}</Format>
<Size>${f.size}</Size><Validation><Type/><Methodology/><Level>Unspecified</Level></Validation><Derivation/>
<CharacterEncoding>UTF-8</CharacterEncoding><ContentEncoding/><LanguageId>${f.lang ? `ISO639-3:${iso3(f.lang)}` : ""}</LanguageId><Anonymized>Unspecified</Anonymized>
${access(level)}<Keys/></WrittenResource>`).join("\n");

  return `<?xml version="1.0"?>
<opex:OPEXMetadata xmlns:opex="http://www.openpreservationexchange.org/opex/v1.2">
<opex:DescriptiveMetadata>
<METATRANSCRIPT xmlns="http://www.mpi.nl/IMDI/Schema/IMDI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.mpi.nl/IMDI/Schema/IMDI_3.0_elar.xsd" Type="SESSION" Version="0" Date="${new Date().toISOString().slice(0, 10)}" Originator="${x(ELAR.originator || `OpenSpeaks Archives ${VERSION}`)}" FormatId="IMDI 3.0 elar" ArchiveHandle="">
<Session>
<Name>${x(name)}</Name>
<Title LanguageId="ISO639-3:eng">${x(title)}</Title>
<Date>${x(date)}</Date>
<Description LanguageId="ISO639-3:eng">${x(desc)}</Description>
<MDGroup>
<Location>
<Continent ${V("Continents")} Type="ClosedVocabulary">${CONTINENT[country] || "Unspecified"}</Continent>
<Country ${V("Countries")} Type="OpenVocabulary">${x(country)}</Country>
${region ? `<Region>${x(region)}</Region>` : ""}
<Address>${x(place)}</Address>
</Location>
<Project><Name>${ELAR.collection}</Name><Title>${ELAR.collection}</Title><Id>${x(ELAR.grant)}</Id><Contact><Name>${x(ELAR.contact)}</Name></Contact><Description>${x(ELAR.project)}</Description></Project>
<Keys><Key Name="MetadataLanguage">ISO639-3:eng: English</Key></Keys>
<Content>
<Genre LanguageId="ISO639-3:eng" ${V("Content-Genre")} Type="OpenVocabulary">${x(genre)}</Genre>
<SubGenre ${V("Content-SubGenre")} Type="OpenVocabulary"/><Task ${V("Content-Task")} Type="OpenVocabulary"/>
<Modalities ${V("Content-Modalities")} Type="OpenVocabulary"/><Subject ${V("Content-Subject")} Type="OpenVocabularyList"/>
<CommunicationContext>
<Interactivity ${V("Content-Interactivity")} Type="ClosedVocabulary">Unspecified</Interactivity>
<PlanningType ${V("Content-PlanningType")} Type="ClosedVocabulary">Unspecified</PlanningType>
<Involvement ${V("Content-Involvement")} Type="ClosedVocabulary">Unspecified</Involvement>
<SocialContext>Unspecified</SocialContext>
<EventStructure ${V("Content-EventStructure")} Type="ClosedVocabulary">Unspecified</EventStructure>
<Channel ${V("Content-Channel")} Type="ClosedVocabulary">Unspecified</Channel>
</CommunicationContext>
<Languages>
<Language><Id>ISO639-3:${x(isoOf(first) || c.iso)}</Id><Name ${V("MPI-Languages")} Type="OpenVocabulary">${x(c.language)}</Name><Description>Subject Language</Description></Language>
${work.map((l) => `<Language><Id>ISO639-3:${x(iso3(l))}</Id><Name ${V("MPI-Languages")} Type="OpenVocabulary">${x(langName(l, c))}</Name><Description>Working Language</Description></Language>`).join("\n")}
</Languages>
<Keys><Key Name="Status">Finished</Key>${s.variety ? `<Key Name="Variety">${x(s.variety)}</Key>` : ""}${topics.map((t, i) => `<Key Name="Topic" LanguageId="ISO639-3:eng" index="${i + 1}">${x(t)}</Key>`).join("")}</Keys>
</Content>
<Actors>
${actors(people(items), c, date)}
</Actors>
</MDGroup>
<Resources>
${resources}
</Resources>
</Session>
</METATRANSCRIPT>
</opex:DescriptiveMetadata>
</opex:OPEXMetadata>
`;
}

const HELP = `npm run elar <session id> [folder]

  npm run elar rnp-r1            Rongpo, session 1, into ../elar/
  npm run elar hoc-r1 ~/Desktop  Ho, session 1, into ~/Desktop/
  npm run elar help              this text (npm keeps -h for itself; use npm run elar -- -h)

A session id is the language code and session number, as on OSA: rnp-r1 holds rnp001, rnp002 and so on.
Put the files in ../incoming/ (OSA_INCOMING to change it), named by the OSA item id:

  incoming/rnp/r1/rnp001/rnp001.mp4      media: .mp4, .mov, .wav or .mp3, one per item
  incoming/rnp/r1/consent/Bimla Badwal/  that person's consent, any file names (.mp4, .wav, .pdf, .jpg)

Subtitles, the record PDF, JSON and Dublin Core come from data/. Items without media are left out.
New people are asked their languages, ethnic group, birth year, education, occupation and a short bio; answers go in data/elar.json.
Out: <folder>/<session id>/ (open) and <folder>/<session id>-consent/ (ELAR staff only), each with its .opex.`;

const id = process.argv[2];
if (!id || ["help", "-h", "--help"].includes(id)) {
  console.log(HELP);
  process.exit(id ? 0 : 1);
}
const s = load(DATA_DIR).collections.flatMap((c) => c.sessions).find((x) => x.id === id);
if (!s) {
  console.error(`No session ${id} in data/. Try npm run elar help.`);
  process.exit(1);
}
const c = s.collection;
const base = join(INCOMING, c.iso, `r${s.n}`);
const root = resolve(process.argv[3] || join(ROOT, "..", "elar"));

const kept = [];
const missing = [];
const mediaOf = (it) => [".mp4", ".mov", ".wav", ".mp3"].map((e) => it.id + e).find((f) => existsSync(join(base, it.id, f)));
for (const it of s.items) (mediaOf(it) ? kept : missing).push(it);
// incoming/<iso>/r<n>/consent/<person>/ holds that person's consent, named for the deposit as Juray's were: Bimla_Badwal_Consent_2.mp4
const consent = [];
if (existsSync(join(base, "consent"))) {
  for (const who of readdirSync(join(base, "consent")).sort()) {
    const dir = join(base, "consent", who);
    if (!statSync(dir).isDirectory()) continue;
    const own = readdirSync(dir).filter((f) => MIME[extname(f).toLowerCase()]).sort();
    own.forEach((f, i) => consent.push({ from: join(dir, f), name: `${who.replace(/[^\p{L}\p{N}]+/gu, "_").replace(/_$/, "")}_Consent${own.length > 1 ? `_${i + 1}` : ""}${extname(f).toLowerCase()}` }));
  }
}

await ask(people(kept));

const out = join(root, s.id);
mkdirSync(out, { recursive: true });
const files = [];
for (const it of kept) {
  const media = mediaOf(it);
  const ext = extname(media);
  copyFileSync(join(base, it.id, media), join(out, media), constants.COPYFILE_FICLONE);
  files.push({ name: media, media: true, type: ext === ".wav" || ext === ".mp3" ? "Audio" : "Video", mime: MIME[ext], size: size(join(out, media)) });
  for (const sub of it.subtitles) {
    writeFileSync(join(out, sub.file), sub.text);
    files.push({ name: sub.file, type: "Subtitles", mime: "text/x-subrip", lang: sub.language, of: media, size: size(join(out, sub.file)) });
  }
  if (browser) {
    recordPdf(it, join(out, `${it.id}.pdf`));
    files.push({ name: `${it.id}.pdf`, type: "Documentation", mime: "application/pdf", lang: "en", of: media, size: size(join(out, `${it.id}.pdf`)) });
  }
  writeFileSync(join(out, `${it.id}.json`), it.raw);
  writeFileSync(join(out, `${it.id}.dc.xml`), dublinCore(it));
  files.push({ name: `${it.id}.json`, type: "Metadata", mime: "application/json", of: media, size: size(join(out, `${it.id}.json`)) });
  files.push({ name: `${it.id}.dc.xml`, type: "Metadata", mime: "text/xml", of: media, size: size(join(out, `${it.id}.dc.xml`)) });
}
writeFileSync(join(out, `${s.id}.opex`), opex({
  name: s.id,
  title: `${c.language} language documentation${c.sessions.length > 1 ? `, session ${s.n}` : ""}`,
  desc: kept.map((it) => `${plain(it.tome.title)} (${it.id}, ${arkUrl(it.id)}): ${plain(it.tome.description)}`).join("\n\n"),
  s, items: kept, files, level: "O",
}));
console.log(`${out}: ${readdirSync(out).length} files`);

// consent recordings go in a bundle of their own, kept from the public
if (consent.length) {
  const name = `${s.id}-consent`;
  const cout = join(root, name);
  mkdirSync(cout, { recursive: true });
  const cfiles = consent.map(({ from, name: f }) => {
    copyFileSync(from, join(cout, f), constants.COPYFILE_FICLONE);
    const ext = extname(f).toLowerCase();
    const media = ext !== ".pdf" && ext !== ".jpg";
    return { name: f, media, type: media ? (ext === ".wav" || ext === ".mp3" ? "Audio" : "Video") : "Consent", mime: MIME[ext], size: size(join(cout, f)) };
  });
  writeFileSync(join(cout, `${name}.opex`), opex({
    name,
    title: `Consent for ${c.language} language documentation${c.sessions.length > 1 ? `, session ${s.n}` : ""}`,
    desc: `Informed consent of the people in ${s.id} (${arkUrl(s.id)}): ${consent.map((f) => f.name).join(", ")}.`,
    s, items: kept, files: cfiles, level: "S",
  }));
  console.log(`${cout}: ${readdirSync(cout).length} files`);
}
if (missing.length) console.log(`Left out, no media: ${missing.map((it) => it.id).join(", ")}. To add one, put it at incoming/${c.iso}/r${s.n}/<id>/<id>.mp4 (or .wav) and run again.`);
if (!consent.length) console.log(`No consent files: put each person's in incoming/${c.iso}/r${s.n}/consent/<their name>/ and run again.`);
if (!browser) console.log("No Chrome, Brave or Chromium found, so no record PDFs.");
