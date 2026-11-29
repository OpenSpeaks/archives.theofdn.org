// an item cited in Chicago, APA and MLA style, and as BibTeX
import { arkName, arkUrl } from "./config.js";
import { plain } from "./records.js";

const SITE = "OpenSpeaks Archives";
const tex = (s) => s.replace(/[&%#_$]/g, "\\$&");

// "First1 Last1" -> ["Last1", "First1"]; a one-word name stays whole
function split(name) {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? [parts.pop(), parts.join(" ")] : [parts[0], ""];
}
const inverted = (name) => split(name).filter(Boolean).join(", ");
const initials = (name) => {
  const [last, first] = split(name);
  return first ? `${last}, ${first.split(/[\s.]+/).filter(Boolean).map((x) => x[0] + ".").join(" ")}` : last;
};

// first author inverted, the rest as written
function list(names, first, join = "and") {
  if (!names.length) return "";
  const all = [first(names[0]), ...names.slice(1)];
  return all.length > 2 ? `${all.slice(0, -1).join(", ")}, ${join} ${all.at(-1)}` : all.join(`, ${join} `);
}

export function citations(it) {
  const tm = it.tome;
  const c = it.session.collection;
  const speakers = it.session.speakers;
  const title = plain(tm.title);
  const year = (String(tm.date || tm.year).match(/\d{4}/) || [""])[0];
  const kind = tm.fileType === "audio" ? "Audio recording" : "Video";
  const lang = `${c.language}${tm.dialect ? ` (${tm.dialect})` : ""} [${c.iso}]`;
  const url = arkUrl(it.id);
  const end = (s) => (/[.?!]$/.test(s) ? s : s + ".");
  return {
    chicago: `${end(list(speakers, inverted))} ${year ? year + ". " : ""}"${end(title)}" ${kind}, ${lang}. ${SITE}. ${url}.`,
    apa: `${list(speakers.map(initials), (x) => x, "&")} (${year || "n.d."}). ${title} [${kind}; ${lang}]. ${SITE}. ${url}`,
    mla: `${end(list(speakers, inverted))} "${end(title)}" ${SITE}${year ? ", " + year : ""}, ${url}.`,
    bibtex: `@misc{${arkName(it.id).split("/").pop()},
  author = {${speakers.map(inverted).join(" and ")}},
  title = {${tex(title)}},${year ? `\n  year = {${year}},` : ""}
  howpublished = {${kind}, ${SITE}},
  language = {${c.language}${tm.dialect ? ` (${tm.dialect})` : ""}},
  url = {${url}},
  note = {${arkName(it.id)}}
}
`,
  };
}
