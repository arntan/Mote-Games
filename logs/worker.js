// Mote Grow play logs. The game sends what happened; nothing can be read back through this address.
// Reading is done from the Cloudflare account (D1 database mote-logs).
const OK = o => o === 'https://mote-games.pages.dev' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o || '');
const MAX_BODY = 500000, CAP = 20 * 1024 * 1024, FULL = 3, SUMMARIES = 60;

async function tidy(db, current) {
  // newest sessions stay whole; older ones (not kept) are cut down to their summary
  await db.batch(['chunks', 'pics'].map(t => db.prepare(
    'DELETE FROM ' + t + ' WHERE session IN (SELECT id FROM sessions WHERE keep=0 AND id<>?1 ORDER BY last DESC LIMIT -1 OFFSET ?2)'
  ).bind(current, FULL - 1)));
  await db.prepare('UPDATE sessions SET bytes=(SELECT IFNULL(SUM(bytes),0) FROM chunks WHERE session=sessions.id)+(SELECT IFNULL(SUM(bytes),0) FROM pics WHERE session=sessions.id)').run();
  // over the cap: oldest not-kept sessions go, then the oldest pieces of the current one
  for (let i = 0; i < 12; i++) {
    const t = await db.prepare('SELECT IFNULL(SUM(bytes),0) n FROM sessions').first();
    if (t.n <= CAP) break;
    const old = await db.prepare('SELECT id FROM sessions WHERE keep=0 AND id<>?1 AND bytes>0 ORDER BY last LIMIT 1').bind(current).first();
    if (old) await db.batch([db.prepare('DELETE FROM chunks WHERE session=?1').bind(old.id), db.prepare('DELETE FROM pics WHERE session=?1').bind(old.id), db.prepare('UPDATE sessions SET bytes=0 WHERE id=?1').bind(old.id)]);
    else {
      await db.prepare('DELETE FROM chunks WHERE rowid IN (SELECT rowid FROM chunks WHERE session=?1 ORDER BY seq LIMIT 20)').bind(current).run();
      await db.prepare('UPDATE sessions SET bytes=(SELECT IFNULL(SUM(bytes),0) FROM chunks WHERE session=?1)+(SELECT IFNULL(SUM(bytes),0) FROM pics WHERE session=?1) WHERE id=?1').bind(current).run();
    }
  }
  await db.prepare('DELETE FROM sessions WHERE keep=0 AND bytes=0 AND id IN (SELECT id FROM sessions ORDER BY last DESC LIMIT -1 OFFSET ?1)').bind(SUMMARIES).run();
  return (await db.prepare('SELECT IFNULL(SUM(bytes),0) n FROM sessions WHERE keep=1').first()).n;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin'), head = OK(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Vary': 'Origin' } : {};
    const say = (t, s = 200) => new Response(t, { status: s, headers: head });
    if (req.method === 'OPTIONS') return say('', 200);
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/log') return say('mote logs');
    if (!OK(origin)) return say('no', 403);
    const body = await req.text();
    if (body.length > MAX_BODY) return say('too big', 413);
    let d; try { d = JSON.parse(body); } catch (e) { return say('bad', 400); }
    if (!d || typeof d.session !== 'string' || !/^[a-z0-9-]{6,40}$/.test(d.session) || !Number.isInteger(d.seq)) return say('bad', 400);
    const db = env.DB, now = Date.now(), str = (v, n) => String(v ?? '').slice(0, n), keep = d.keep ? 1 : 0;
    const sum = str(JSON.stringify(d.summary ?? {}), 4000);
    // a late resend of an old piece must not undo a newer summary or keep flag
    await db.prepare((
      'INSERT INTO sessions(id,dev,build,started,last,keep,summary,seq,bytes) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,0) ' +
      'ON CONFLICT(id) DO UPDATE SET last=?5, keep=CASE WHEN ?8>=seq THEN ?6 ELSE keep END, summary=CASE WHEN ?8>=seq THEN ?7 ELSE summary END, seq=MAX(seq,?8) '))
      .bind(d.session, str(d.dev, 20), str(d.build, 20), Number(d.started) || now, now, keep, sum, d.seq).run();
    if (typeof d.data === 'string' && d.data.length)
      await db.prepare('INSERT OR REPLACE INTO chunks(session,seq,at,data,bytes) VALUES(?1,?2,?3,?4,?5)').bind(d.session, d.seq, Number(d.at) || now, d.data, d.data.length).run();
    if (typeof d.pic === 'string' && d.pic.length && d.pic.length < 300000)
      await db.prepare('INSERT OR REPLACE INTO pics(session,seq,at,jpg,bytes) VALUES(?1,?2,?3,?4,?5)').bind(d.session, d.seq, Number(d.at) || now, d.pic, d.pic.length).run();
    const kept = await tidy(db, d.session);
    return say(kept > CAP * 0.8 ? 'full' : 'ok');
  }
};
