// data/names.json from the build, kept a few minutes
const TTL = 5 * 60 * 1000;
let cache = null;

export async function getNames(site) {
  if (cache && Date.now() - cache.at < TTL) return cache.names;
  const res = await fetch(`${site}data/names.json`, { cf: { cacheTtl: 300, cacheEverything: true } });
  if (!res.ok) throw new Error(`names.json: ${res.status}`);
  cache = { names: await res.json(), at: Date.now() };
  return cache.names;
}
