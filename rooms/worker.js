// Mote Grow rooms: passes messages between the phones in one room, and decides which phone is the host.
// The room's owner (whoever opened it) always gets hosting back. If the host goes quiet, another player takes over.
const OK = o => !o || o === 'https://mote-games.pages.dev' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
export default {
  async fetch(req, env) {
    const m = new URL(req.url).pathname.match(/^\/r\/([A-Z0-9]{4})$/);
    if (!m) return new Response('mote rooms', { status: 200 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    if (!OK(req.headers.get('Origin'))) return new Response('no', { status: 403 });
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
  }
};

const GRACE = 8000;      // how long a dropped host has to come back before someone takes over
const SILENT = 9000;     // a phone that says nothing for this long has gone
const KEEP = 6 * 3600e3; // how long an empty room is remembered
const MAX = 8;

export class Room {
  constructor(state) {
    this.state = state;
    this.peers = new Map();
    this.n = 0; this.host = null; this.electAt = 0; this.yieldTo = null; this.yieldAt = 0; this.timer = null;
    this.info = null; // { owner, at, cp, by }
    state.blockConcurrencyWhile(async () => { this.info = (await state.storage.get('info')) || null; });
  }
  async fetch(req) {
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    const q = new URL(req.url).searchParams;
    const pid = (q.get('pid') || '').slice(0, 40) || 'p' + Math.random().toString(36).slice(2);
    const opening = q.has('host'), view = q.has('view');
    const answer = () => new Response(null, { status: 101, webSocket: client });
    const fail = why => { send(ws, sys({ sys: why })); ws.close(4000, why); return answer(); };
    const live = this.info && (this.peers.size > 0 || Date.now() - this.info.at < KEEP);
    if (opening) {
      if (live && this.info.owner !== pid) return fail('taken');
      if (!live || this.info.owner !== pid) this.info = { owner: pid, at: Date.now(), cp: null, by: '' };
      this.save();
    } else if (!live) return fail('nohost');
    // the same phone coming back replaces its old connection
    for (const p of [...this.peers.values()]) if (p.pid === pid) this.drop(p, false);
    if (this.peers.size >= MAX) return fail('full');
    const me = { id: 'g' + (++this.n), ws, pid, view, ready: false, seen: Date.now() };
    this.peers.set(me.id, me);
    ws.addEventListener('message', e => this.message(me, e.data));
    const gone = () => { if (this.peers.get(me.id) === me) this.drop(me, true); };
    ws.addEventListener('close', gone); ws.addEventListener('error', gone);
    if (!this.timer) this.timer = setInterval(() => this.tick(), 500);

    const isOwner = pid === this.info.owner && !view;
    const hosted = !!this.host && this.host !== me;
    send(ws, sys({ sys: 'hi', id: me.id, owner: isOwner, hosted }));
    if (!hosted) {
      if (isOwner) this.promote(me);
      else if (!this.electAt) this.electAt = Date.now() + GRACE;
    } else if (isOwner) {
      // hand it back: the current host sends the latest state, then steps down
      this.yieldTo = me; this.yieldAt = Date.now() + 3000;
      send(this.host.ws, sys({ sys: 'yield' }));
    } else send(this.host.ws, sys({ sys: 'join', id: me.id, view }));
    return answer();
  }
  message(me, data) {
    if (this.peers.get(me.id) !== me || typeof data !== 'string' || data.length > 900000) return;
    me.seen = Date.now();
    const i = data.indexOf('\n'); if (i < 0) return;
    const to = data.slice(0, i);
    if (to === 'r') { let o; try { o = JSON.parse(data.slice(i + 1)); } catch (e) { return; } return this.control(me, o); }
    const msg = (this.host === me ? 'h' : me.id) + data.slice(i);
    if (to === '*') { for (const p of this.peers.values()) if (p !== me) send(p.ws, msg); }
    else send((to === 'h' ? this.host : this.peers.get(to))?.ws, msg);
  }
  control(me, o) {
    if (o.t === 'ping') send(me.ws, sys({ sys: 'pong' }));
    else if (o.t === 'ready') me.ready = true;
    else if (o.t === 'cp' || o.t === 'yield') {
      if (this.host !== me || !o.cp) return;
      this.info.cp = o.cp; this.info.by = me.pid; this.info.at = Date.now(); this.save();
      if (o.t === 'yield' && this.yieldTo) { const next = this.yieldTo; this.yieldTo = null; me.ready = true; this.promote(next); }
      else for (const p of this.peers.values()) if (p !== me && !p.view) send(p.ws, sys({ sys: 'cp', cp: o.cp }));
    } else if (o.t === 'bye') {
      const wasHost = this.host === me;
      this.drop(me, true); try { me.ws.close(1000, 'bye'); } catch (e) {}
      if (wasHost) this.electAt = Date.now();
    } else if (o.t === 'end' && me.pid === this.info.owner) {
      for (const p of this.peers.values()) { send(p.ws, sys({ sys: 'closed' })); try { p.ws.close(1000, 'closed'); } catch (e) {} }
      this.peers.clear(); this.host = null; this.info = null; this.stop();
      this.state.storage.deleteAll();
    }
  }
  promote(next) {
    this.host = next; this.electAt = 0; this.yieldTo = null;
    const others = [...this.peers.values()].filter(p => p !== next);
    const cp = this.info.cp && this.info.by !== next.pid ? this.info.cp : null;
    send(next.ws, sys({ sys: 'host', you: true, cp, peers: others.map(p => ({ id: p.id, view: p.view })) }));
    for (const p of others) send(p.ws, sys({ sys: 'host', you: false }));
  }
  drop(p, tell) {
    this.peers.delete(p.id);
    if (!tell) { try { p.ws.close(4002, 'replaced'); } catch (e) {} }
    if (this.host === p) {
      this.host = null; this.electAt = Date.now() + GRACE;
      for (const q of this.peers.values()) send(q.ws, sys({ sys: 'hostgone' }));
    } else if (tell) for (const q of this.peers.values()) send(q.ws, sys({ sys: 'left', id: p.id }));
    if (this.yieldTo === p) this.yieldTo = null;
    if (!this.peers.size) { this.stop(); if (this.info) { this.info.at = Date.now(); this.save(); } this.host = null; this.electAt = 0; }
  }
  tick() {
    const now = Date.now();
    for (const p of [...this.peers.values()]) if (now - p.seen > SILENT) { this.drop(p, true); try { p.ws.close(4001, 'idle'); } catch (e) {} }
    if (this.yieldTo && now > this.yieldAt) this.promote(this.yieldTo);
    if (!this.host && this.electAt && now >= this.electAt) {
      // the owner first, then whoever has been playing longest
      const list = [...this.peers.values()].filter(p => !p.view);
      const next = list.find(p => p.pid === this.info.owner) || list.find(p => p.ready);
      if (next) this.promote(next);
    }
  }
  stop() { clearInterval(this.timer); this.timer = null; }
  save() { this.state.storage.put('info', this.info); }
}
const sys = o => 's\n' + JSON.stringify(o);
function send(ws, m) { try { ws && ws.send(m); } catch (e) {} }
