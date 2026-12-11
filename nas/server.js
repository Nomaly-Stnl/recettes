// Titi-Sti — serveur pour NAS (Node 22+, aucune dépendance : http + node:sqlite)
// Sert l'appli (dossier public/) et une petite API de synchronisation + relais vers Claude.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = +process.env.PORT || 8080;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC_DIR = process.env.PUBLIC_DIR || path.join(__dirname, 'public');
const USERS = (process.env.USERS || '').split(',').map(s => s.trim()).filter(Boolean);
// Clé Claude : celle saisie dans l'appli (data/claude-key.txt) prime sur reglages.txt
const KEY_FILE = path.join(DATA_DIR, 'claude-key.txt');
const getKey = () => { try { const k = fs.readFileSync(KEY_FILE, 'utf8').trim(); if (k) return k; } catch { } return (process.env.ANTHROPIC_API_KEY || '').trim(); };
const keyHint = (k) => k ? '…' + k.slice(-4) : '';
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
const MAX_BODY = 30 * 1024 * 1024;

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'titi-sti.db'));
db.exec(`PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, data TEXT);
  CREATE INDEX IF NOT EXISTS items_rev ON items(rev);
  CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
  CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY COLLATE NOCASE, created INTEGER);`);
// Prénoms : ceux de reglages.txt (facultatif) + ceux créés depuis l'appli
const addUser = db.prepare('INSERT OR IGNORE INTO users(name, created) VALUES(?, ?)');
const findUser = db.prepare('SELECT name FROM users WHERE name = ?');
const listUsers = () => db.prepare('SELECT name FROM users ORDER BY created, name').all().map(r => r.name);
for (const u of USERS) addUser.run(u, 0);
function cleanName(n) {
  n = String(n || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!/^[\p{L}][\p{L} '\-]{0,29}$/u.test(n)) return null;
  return n.charAt(0).toLocaleUpperCase('fr') + n.slice(1);
}
const getMeta = db.prepare('SELECT v FROM meta WHERE k = ?');
const setMeta = db.prepare('INSERT INTO meta(k, v) VALUES(?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v');
const getItem = db.prepare('SELECT id, rev, deleted, data FROM items WHERE id = ?');
const putItem = db.prepare('INSERT INTO items(id, rev, deleted, data) VALUES(?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET rev = excluded.rev, deleted = excluded.deleted, data = excluded.data');
const since = db.prepare('SELECT id, rev, deleted, data FROM items WHERE rev > ? ORDER BY rev LIMIT 500');
const nextRev = () => { const r = (+(getMeta.get('rev')?.v || 0)) + 1; setMeta.run('rev', String(r)); return r; };
const curRev = () => +(getMeta.get('rev')?.v || 0);

/* ---------- Sauvegarde automatique : une copie complète et cohérente de la base par jour (vers 2 h), 7 jours gardés. Hyper Backup (4 h) l'emporte ensuite sur la clé USB avec le dossier sentinel ---------- */
const BACKUP_DIR = path.join(DATA_DIR, 'sauvegardes');
function dailyBackup() {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const d = new Date(), day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const file = path.join(BACKUP_DIR, `titi-sti-${day}.db`);
    if (fs.existsSync(file)) return;
    // Faite vers 2 h, avant la sauvegarde Hyper Backup de 4 h (sauf au tout premier démarrage)
    const hasAny = fs.readdirSync(BACKUP_DIR).some(f => f.endsWith('.db'));
    if (hasAny && d.getHours() < 2) return;
    db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
    const all = fs.readdirSync(BACKUP_DIR).filter(f => /^titi-sti-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
    for (const f of all.slice(0, Math.max(0, all.length - 7))) fs.unlinkSync(path.join(BACKUP_DIR, f));
    console.log('Sauvegarde du jour :', path.basename(file));
  } catch (e) { console.error('Sauvegarde impossible :', e.message); }
}
dailyBackup();
setInterval(dailyBackup, 60 * 60 * 1000);

/* ---------- Fusion : chacun garde ses données personnelles, la liste de courses fusionne article par article ---------- */
const PERSONAL = ['ratings', 'favs'];
const LIST_ARRAYS = ['plan', 'items'];
function mergeMap(a = {}, b = {}) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) if (!out[k] || (v?.u || 0) >= (out[k]?.u || 0)) out[k] = v;
  return out;
}
function mergeEntries(a = [], b = [], gone = {}) {
  const m = new Map();
  for (const e of a || []) if (e && e.id) m.set(e.id, e);
  for (const e of b || []) if (e && e.id) { const o = m.get(e.id); if (!o || (e.u || 0) >= (o.u || 0)) m.set(e.id, e); }
  return [...m.values()].filter(e => !(gone[e.id] >= (e.u || 0)));
}
function mergeItem(old, inc) {
  if (!old) return inc;
  const newerBase = (inc.baseU || 0) >= (old.baseU || 0);
  const base = newerBase ? inc : old;
  const out = { ...base };
  out.ratings = mergeMap(old.ratings, inc.ratings);
  out.favs = mergeMap(old.favs, inc.favs);
  if (old.kind === 'list' || inc.kind === 'list') {
    const gone = {};
    for (const g of [old.gone || {}, inc.gone || {}]) for (const [k, v] of Object.entries(g)) gone[k] = Math.max(gone[k] || 0, +v || 0);
    const cutoff = Date.now() - 60 * 864e5;
    for (const k of Object.keys(gone)) if (gone[k] < cutoff) delete gone[k];
    for (const f of LIST_ARRAYS) out[f] = mergeEntries(old[f], inc[f], gone);
    out.gone = gone;
  }
  out.updatedAt = Math.max(old.updatedAt || 0, inc.updatedAt || 0);
  return out;
}
const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id);
const KINDS = ['recipe', 'bottle', 'list'];

/* ---------- HTTP ---------- */
function send(res, code, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const data = isBuf ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(code, { 'content-type': isBuf ? headers['content-type'] : (typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8'), 'content-length': data.length, ...headers });
  res.end(data);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > MAX_BODY) { reject(new Error('too big')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json' };
function serveStatic(req, res, pathname) {
  let p = decodeURIComponent(pathname);
  if (p === '/' || p === '') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, 'interdit');
  fs.readFile(file, (err, buf) => {
    if (err) {
      // Partage Android (POST /share-target) géré par le service worker ; sinon on renvoie l'appli
      return fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, b2) => e2 ? send(res, 404, 'introuvable') : send(res, 200, b2, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' }));
    }
    const ext = path.extname(file);
    const noCache = ['.html', '.json'].includes(ext) || p === '/sw.js';
    send(res, 200, buf, { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': noCache ? 'no-cache' : 'public, max-age=86400' });
  });
}

async function api(req, res, url) {
  const route = url.pathname.replace(/^\/api/, '');
  if (route === '/health') return send(res, 200, { ok: true, rev: curRev() });
  if (route === '/config' && req.method === 'GET') { const k = getKey(); return send(res, 200, { users: listUsers(), claude: !!k, keyHint: keyHint(k), model: MODEL, rev: curRev() }); }

  if (route === '/users' && req.method === 'POST') {
    let body; try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'Requête invalide' }); }
    const n = cleanName(body.name);
    if (!n) return send(res, 400, { error: 'Prénom invalide (lettres, espaces, tirets ; 30 caractères max).' });
    const ex = findUser.get(n);
    if (!ex) addUser.run(n, Date.now());
    return send(res, 200, { name: ex ? ex.name : n, created: !ex, users: listUsers() });
  }

  if (route === '/claude-key' && req.method === 'POST') {
    let body; try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'Requête invalide' }); }
    const k = String(body.key || '').trim();
    if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k)) return send(res, 400, { error: 'Ce n’est pas une clé Claude valide (elle commence par sk-ant-).' });
    try {
      const r = await fetch('https://api.anthropic.com/v1/models?limit=1', { headers: { 'x-api-key': k, 'anthropic-version': '2023-06-01' } });
      if (r.status === 401 || r.status === 403) return send(res, 400, { error: 'Clé refusée par Anthropic (expirée ou désactivée ?).' });
      if (!r.ok) return send(res, 502, { error: 'Anthropic ne répond pas correctement (' + r.status + '), réessayez.' });
    } catch (e) { return send(res, 502, { error: 'Le NAS n’arrive pas à joindre Anthropic : ' + e.message }); }
    fs.writeFileSync(KEY_FILE, k + '\n', { mode: 0o600 });
    return send(res, 200, { ok: true, keyHint: keyHint(k) });
  }

  if (route === '/changes' && req.method === 'GET') {
    const s = Math.max(0, +url.searchParams.get('since') || 0);
    const rows = since.all(s);
    return send(res, 200, {
      rev: rows.length ? rows[rows.length - 1].rev : curRev(), more: rows.length === 500,
      items: rows.map(r => r.deleted ? { id: r.id, deleted: true } : JSON.parse(r.data)),
    });
  }

  if (route === '/items' && req.method === 'POST') {
    let body; try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'JSON invalide' }); }
    const items = Array.isArray(body.items) ? body.items : [];
    const out = [];
    db.exec('BEGIN');
    try {
      for (const inc of items) {
        if (!inc || !validId(inc.id) || !KINDS.includes(inc.kind)) continue;
        const row = getItem.get(inc.id);
        const old = row && !row.deleted ? JSON.parse(row.data) : null;
        if (row && row.deleted && (inc.baseU || 0) <= (+row.data || 0)) continue; // supprimé ailleurs après cette modif
        const merged = mergeItem(old, inc);
        putItem.run(merged.id, nextRev(), 0, JSON.stringify(merged));
        out.push(merged);
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); console.error(e); return send(res, 500, { error: 'Erreur base de données' }); }
    return send(res, 200, { rev: curRev(), items: out });
  }

  const del = route.match(/^\/items\/([A-Za-z0-9_-]{1,80})$/);
  if (del && req.method === 'DELETE') {
    putItem.run(del[1], nextRev(), 1, String(Date.now()));
    return send(res, 200, { rev: curRev() });
  }

  if (route === '/claude' && req.method === 'POST') {
    const API_KEY = getKey();
    if (!API_KEY) return send(res, 503, { error: { message: 'Aucune clé Claude configurée sur le NAS (ANTHROPIC_API_KEY).' } });
    let body; try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: { message: 'Requête invalide' } }); }
    body.model = body.model || MODEL;
    const headers = { 'content-type': 'application/json', 'x-api-key': API_KEY, 'anthropic-version': '2023-06-01' };
    if ((body.tools || []).some(t => String(t.type || '').startsWith('web_fetch'))) headers['anthropic-beta'] = 'web-fetch-2025-09-10';
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body) });
      const txt = await r.text();
      if (r.status === 401) return send(res, 401, { error: { message: 'La clé Claude a expiré ou a été refusée. Changez-la dans ⚙ Réglages.' } });
      return send(res, r.status, txt, { 'content-type': 'application/json; charset=utf-8' });
    } catch (e) { return send(res, 502, { error: { message: 'Le NAS n’arrive pas à joindre Claude : ' + e.message } }); }
  }
  return send(res, 404, { error: 'route inconnue' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, url.pathname);
    send(res, 405, 'méthode non autorisée');
  } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { error: 'erreur serveur' }); }
});
server.listen(PORT, () => console.log(`Titi-Sti sur le port ${PORT} · utilisateurs : ${listUsers().join(', ') || 'aucun pour l’instant'} · Claude : ${getKey() ? 'oui' : 'non (à saisir dans ⚙ Réglages de l’appli)'}`));
module.exports = { mergeItem };
