// OpenRefine reconciliation (API 0.2) for OpenSpeaks Archives, after the one in rtd
import { getNames } from "./data.js";
import { bestScore, normalize } from "./match.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const TYPES = [
  { id: "item", name: "Item" },
  { id: "session", name: "Session" },
  { id: "collection", name: "Collection" },
  { id: "wordlist", name: "Word list" },
  { id: "person", name: "Person" },
  { id: "language", name: "Language or variety" },
];
const TYPE = Object.fromEntries(TYPES.map((t) => [t.id, t]));

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...CORS } });

const manifest = (site) => ({
  versions: ["0.2"],
  name: "OpenSpeaks Archives",
  identifierSpace: site,
  schemaSpace: `${site}data/#ids`,
  defaultTypes: TYPES,
  view: { url: `${site}{{id}}/` },
});

// an OSA ID typed as is, or as its ARK, matches outright
function score(query, n) {
  const q = normalize(query).replace(/^(https?:\/\/n2t\.?net\/)?ark:\/?15056\/osa-/, "");
  return q === n.id ? 100 : bestScore(query, n);
}

function reconcile(q, names) {
  const limit = Math.min(Math.max(1, Number(q.limit) || 3), 10);
  const pool = q.type ? names.filter((n) => n.type === q.type) : names;
  const scored = pool
    .map((n) => ({ n, score: score(q.query ?? "", n) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);
  // only a single exact hit auto-matches
  const sure = scored[0]?.score === 100 && !(scored[1]?.score === 100);
  return {
    result: scored.slice(0, limit).map((r, i) => ({
      id: r.n.id,
      name: r.n.name,
      description: r.n.description,
      score: r.score,
      match: i === 0 && sure,
      type: [TYPE[r.n.type]],
    })),
  };
}

async function queriesOf(request, url) {
  let raw = url.searchParams.get("queries");
  if (request.method === "POST") raw = new URLSearchParams(await request.text()).get("queries") ?? raw;
  if (raw) return JSON.parse(raw);
  if (url.searchParams.has("query")) {
    const p = url.searchParams;
    return { q0: { query: p.get("query"), type: p.get("type") ?? undefined, limit: p.get("limit") ?? undefined } };
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const site = env.SITE_URL;
    const url = new URL(request.url);
    let queries;
    try {
      queries = await queriesOf(request, url);
    } catch {
      return json({ error: "queries isn't valid JSON" }, 400);
    }
    if (!queries) return json(manifest(site));
    let names;
    try {
      names = await getNames(site);
    } catch (err) {
      return json({ error: `can't load the names: ${err.message}` }, 502);
    }
    const out = {};
    for (const [key, q] of Object.entries(queries)) out[key] = reconcile(q, names);
    return json(out);
  },
};
