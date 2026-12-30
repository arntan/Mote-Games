// Mote Grow rooms: a tiny relay. It only passes messages between the phones in one room.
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
export class Room {
  constructor() { this.peers = new Map(); this.n = 0; }
  fetch(req) {
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    const host = new URL(req.url).searchParams.has('host');
    const fail = why => { ws.send('s\n' + JSON.stringify({ sys: why })); ws.close(4000, why); return new Response(null, { status: 101, webSocket: client }); };
    if (host && this.peers.has('h')) return fail('taken');
    if (!host && !this.peers.has('h')) return fail('nohost');
    if (this.peers.size >= 6) return fail('full');
    const id = host ? 'h' : 'g' + (++this.n);
    this.peers.set(id, ws);
    ws.send('s\n' + JSON.stringify({ sys: 'hi', id, peers: [...this.peers.keys()].filter(k => k !== id) }));
    this.tell(id, { sys: 'join', id });
    ws.addEventListener('message', e => {
      if (typeof e.data !== 'string' || e.data.length > 900000) return;
      const i = e.data.indexOf('\n'); if (i < 0) return;
      const to = e.data.slice(0, i), msg = id + e.data.slice(i);
      if (to === '*') { for (const [k, p] of this.peers) if (k !== id) send(p, msg); }
      else send(this.peers.get(to), msg);
    });
    const gone = () => {
      if (this.peers.get(id) !== ws) return;
      this.peers.delete(id); this.tell(id, { sys: 'left', id });
    };
    ws.addEventListener('close', gone); ws.addEventListener('error', gone);
    return new Response(null, { status: 101, webSocket: client });
  }
  tell(from, o) { for (const [k, p] of this.peers) if (k !== from) send(p, 's\n' + JSON.stringify(o)); }
}
function send(ws, m) { try { ws && ws.send(m); } catch (e) {} }
