const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const MAX_ROOM = parseInt(process.env.MAX_ROOM || '8', 10);
const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));

// STUN is free. For friends behind strict networks, add a TURN server via env vars.
const iceServers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
if (process.env.TURN_URL) {
  iceServers.push({
    urls: process.env.TURN_URL.split(',').map(s => s.trim()),
    username: process.env.TURN_USER,
    credential: process.env.TURN_PASS,
  });
}

const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/healthz') { res.writeHead(200); return res.end('ok'); }
  if (u === '/config') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ iceServers }));
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(html);
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
const rooms = new Map(); // room -> Map(id -> ws)
let seq = 0;

const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
const others = (ws) => [...(rooms.get(ws.room) || new Map()).values()].filter(p => p !== ws);

wss.on('connection', (ws) => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.type !== 'string') return;

    if (m.type === 'join') {
      if (ws.room) return;
      const room = String(m.room || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32);
      if (!room) return send(ws, { type: 'error', message: 'Invalid room name' });
      let r = rooms.get(room);
      if (!r) { r = new Map(); rooms.set(room, r); }
      if (r.size >= MAX_ROOM) return send(ws, { type: 'error', message: 'Room is full' });
      ws.id = Math.random().toString(36).slice(2, 10) + (++seq).toString(36);
      ws.room = room;
      ws.info = { name: String(m.name || 'Guest').slice(0, 24), cam: m.cam !== false, mic: m.mic !== false };
      const existing = [...r.values()].map(p => ({ id: p.id, ...p.info }));
      r.set(ws.id, ws);
      send(ws, { type: 'welcome', id: ws.id, peers: existing });
      others(ws).forEach(p => send(p, { type: 'peer-joined', peer: { id: ws.id, ...ws.info } }));
      return;
    }
    if (!ws.room) return;
    if (m.type === 'signal') {
      const t = rooms.get(ws.room).get(m.to);
      if (t) send(t, { type: 'signal', from: ws.id, data: m.data });
    } else if (m.type === 'presence') {
      ws.info.cam = !!m.cam; ws.info.mic = !!m.mic;
      others(ws).forEach(p => send(p, { type: 'presence', id: ws.id, cam: ws.info.cam, mic: ws.info.mic }));
    } else if (m.type === 'chat') {
      const text = String(m.text || '').slice(0, 300);
      if (!text) return;
      const msg = { type: 'chat', from: ws.id, name: ws.info.name, text };
      rooms.get(ws.room).forEach(p => send(p, msg));
    }
  });

  ws.on('close', () => {
    if (!ws.room) return;
    const r = rooms.get(ws.room);
    if (!r) return;
    r.delete(ws.id);
    r.forEach(p => send(p, { type: 'peer-left', id: ws.id }));
    if (r.size === 0) rooms.delete(ws.room);
  });
  ws.on('error', () => {});
});

// Heartbeat keeps connections alive through free-host proxies and clears dead sockets
setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.alive) return ws.terminate();
    ws.alive = false;
    ws.ping();
  });
}, 25000);

server.listen(PORT, () => console.log('Huddle running on port ' + PORT));
