// Mote Grow maps: the game drops a map here by name so it can be read and built into the game.
// There is no way to read a map back through this address; it is write only.
const OK = o => o === 'https://mote-games.pages.dev' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o || '');
const MAX = 200000, KEEP = 300;
export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin'), head = OK(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'PUT', 'Vary': 'Origin' } : {};
    const say = (t, s = 200) => new Response(t, { status: s, headers: head });
    if (req.method === 'OPTIONS') return say('', 200);
    const m = new URL(req.url).pathname.match(/^\/map\/([^/]{1,80})$/);
    if (!m || req.method !== 'PUT') return say('mote maps');
    if (!OK(origin)) return say('no', 403);
    const body = await req.text();
    if (body.length > MAX) return say('too big', 413);
    let d; try { d = JSON.parse(body); } catch (e) { return say('not a map', 400); }
    if (d?.v !== 1 || typeof d.cells !== 'string') return say('not a map', 400);
    let name; try { name = decodeURIComponent(m[1]).trim().slice(0, 24); } catch (e) { return say('bad name', 400); }
    if (!name) return say('bad name', 400);
    const key = 'map:' + name;
    if (await env.MAPS.get(key) === null && (await env.MAPS.list({ prefix: 'map:', limit: KEEP })).keys.length >= KEEP) return say('full', 507);
    await env.MAPS.put(key, body, { metadata: { at: Date.now() } });
    return say('ok');
  }
};
