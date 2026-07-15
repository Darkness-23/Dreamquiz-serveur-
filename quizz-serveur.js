const express = require('express');
const app = express();
app.use(express.json());

// CORS for local file origins
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

const sessions = {};

function makeExpiresAt(ttlSeconds) {
  return new Date(Date.now() + (ttlSeconds || 3600) * 1000).toISOString();
}
function isExpired(session) {
  if (!session || !session.expiresAt) return false;
  return Date.now() > Date.parse(session.expiresAt);
}

setInterval(() => {
  const now = Date.now();
  Object.keys(sessions).forEach(id => {
    const s = sessions[id];
    if (s && s.expiresAt && now > Date.parse(s.expiresAt)) {
      delete sessions[id];
      console.log(`Session ${id} expired and removed`);
    }
  });
}, 60 * 1000);

app.get('/api/ping', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/admin/sessions', (req, res) => {
  const list = Object.entries(sessions).map(([id, s]) => ({
    id,
    owner: s.owner,
    questionCount: (s.questions && s.questions.length) || 0,
    participants: (s.participants && s.participants.length) || 0,
    createdAt: s.createdAt,
    expiresAt: s.expiresAt,
    ttlSeconds: s.ttlSeconds
  }));
  res.json(list);
});

app.delete('/api/admin/session/:id', (req, res) => {
  const id = req.params.id;
  if (!sessions[id]) return res.status(404).json({ error: 'Not found' });
  delete sessions[id];
  res.json({ ok: true });
});

app.post('/api/admin/session/:id/extend', (req, res) => {
  const id = req.params.id;
  const { ttlSeconds } = req.body || {};
  const s = sessions[id];
  if (!s) return res.status(404).json({ error: 'Not found' });
  const ttl = Number(ttlSeconds) || 3600;
  s.ttlSeconds = ttl;
  s.expiresAt = makeExpiresAt(ttl);
  sessions[id] = s;
  res.json({ ok: true, expiresAt: s.expiresAt });
});

function generateSessionId() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

app.post('/api/session', (req, res) => {
  const { owner, questions, ttlSeconds } = req.body || {};
  if (!questions || !Array.isArray(questions)) return res.status(400).json({ error: 'Invalid questions' });
  let id = generateSessionId();
  while (sessions[id]) id = generateSessionId();
  const ttl = Number(ttlSeconds) || 3600;
  const createdAt = new Date().toISOString();
  const expiresAt = makeExpiresAt(ttl);
  sessions[id] = { owner: owner || '', questions, participants: [], createdAt, ttlSeconds: ttl, expiresAt };
  res.json({ id, expiresAt });
});

app.get('/api/session/:id', (req, res) => {
  const id = req.params.id;
  const s = sessions[id];
  if (!s) return res.status(404).json({ error: 'Not found' });
  if (isExpired(s)) {
    delete sessions[id];
    return res.status(404).json({ error: 'Expired' });
  }
  res.json(s);
});

app.post('/api/session/:id/join', (req, res) => {
  const id = req.params.id;
  const { pseudo } = req.body || {};
  if (!pseudo) return res.status(400).json({ error: 'Missing pseudo' });
  const s = sessions[id];
  if (!s) return res.status(404).json({ error: 'Not found' });
  if (isExpired(s)) {
    delete sessions[id];
    return res.status(410).json({ error: 'Session expired' });
  }
  const existing = s.participants.findIndex(p => p.pseudo.toLowerCase() === pseudo.toLowerCase());
  if (existing === -1) s.participants.push({ pseudo, points: 0, updated: new Date().toISOString() });
  res.json(s);
});

app.post('/api/session/:id/result', (req, res) => {
  const id = req.params.id;
  const { pseudo, points } = req.body || {};
  if (!pseudo || typeof points !== 'number') return res.status(400).json({ error: 'Missing data' });
  const s = sessions[id];
  if (!s) return res.status(404).json({ error: 'Not found' });
  if (isExpired(s)) {
    delete sessions[id];
    return res.status(410).json({ error: 'Session expired' });
  }
  const existing = s.participants.findIndex(p => p.pseudo.toLowerCase() === pseudo.toLowerCase());
  const participant = { pseudo, points, updated: new Date().toISOString() };
  if (existing >= 0) s.participants[existing] = participant; else s.participants.push(participant);
  res.json(s);
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Quiz server listening on port ${PORT}`));
