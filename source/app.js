'use strict';
/* =====================================================================
   Titi-Sti — recettes & bar, appli locale (PWA). Données 100 % dans le téléphone.
   ===================================================================== */

const APP_ID = 'recettes-bar';
const APP_VERSION = '1.3';
const RECIPE_CATS = {
  entree:  { label: 'Entrée',   color: '#6a9f3c' },
  plat:    { label: 'Plat',     color: '#c4572e' },
  dessert: { label: 'Dessert',  color: '#d2557f' },
  boisson: { label: 'Boisson',  color: '#2f7fb5' },
  autre:   { label: 'Autre',    color: '#7d8590' },
};
const BAR_CATS = {
  gin:     { label: 'Gin',     color: '#2f8f6b', extra: [['botanicals', 'Botaniques'], ['tonic', 'Tonic conseillé'], ['garnish', 'Garniture']] },
  rhum:    { label: 'Rhum',    color: '#c7801f', extra: [['age', 'Âge'], ['origin', 'Origine (canne / mélasse)'], ['spiced', 'Épicé ?']] },
  whisky:  { label: 'Whisky',  color: '#7a4a24', extra: [['age', 'Âge'], ['peated', 'Tourbé ?'], ['cask', 'Type de fût']] },
  sirop:   { label: 'Sirop',   color: '#d2557f', extra: [['flavor', 'Parfum'], ['usage', 'Usage']] },
  liqueur: { label: 'Liqueur', color: '#7b52b8', extra: [['flavor', 'Parfum'], ['usage', 'Usage']] },
  autre:   { label: 'Autre',   color: '#7d8590', extra: [] },
};
const DIFFS = ['Facile', 'Moyen', 'Difficile'];
const QR_MAX = 1500; // caractères max d'un lien encodé en QR (lisible écran à écran)

/* ---------- petites aides ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));
const norm = (s) => String(s || '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const today = () => new Date().toISOString().slice(0, 10);
const clone = (o) => JSON.parse(JSON.stringify(o));
/* ---------- sécurité : tout ce qui vient d'une carte reçue ou d'un fichier est nettoyé ---------- */
const num = (v, min, max) => { if (v === null || v === undefined || v === '') return null; v = Number(v); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null; };
const note = (v) => { v = num(v, 0, 10); return v == null ? null : Math.round(v * 2) / 2; };
const str = (v, max = 5000) => (v == null ? '' : String(v)).slice(0, max);
const safeId = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v)) ? v : uid();
const safeImg = (v) => (typeof v === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v)) ? v : null;
const safeUrl = (v) => (typeof v === 'string' && /^https?:\/\/[^\s"'<>]+$/i.test(v)) ? v.slice(0, 2000) : '';
const safeMine = (m) => ({ rating: note(m?.rating), comment: str(m?.comment), tastedAt: str(m?.tastedAt, 20) });
const safeOthers = (a) => (Array.isArray(a) ? a : []).slice(0, 20).map(o => ({ author: str(o?.author, 40), rating: note(o?.rating), comment: str(o?.comment), at: str(o?.at, 20) }));
function sanitizeItem(it) {
  if (it && it.kind === 'list') return sanitizeList(it);
  if (!it || (it.kind !== 'recipe' && it.kind !== 'bottle')) return null;
  const base = { id: safeId(it.id), kind: it.kind, createdAt: num(it.createdAt, 0, 1e14) || Date.now(), updatedAt: num(it.updatedAt, 0, 1e14) || 0,
    photo: safeImg(it.photo), mine: safeMine(it.mine), others: safeOthers(it.others), demo: !!it.demo,
    origin: it.origin ? { author: str(it.origin.author, 40), fromId: str(it.origin.fromId, 64), title: str(it.origin.title, 200) } : null };
  if (it.kind === 'recipe') return { ...base, base: cleanRecipe(it.base || {}), current: it.current ? cleanRecipe(it.current) : null, favorite: !!it.favorite, sourceUrl: safeUrl(it.sourceUrl) };
  const b = cleanBottle(it.base || {}); b.price = num(it.base?.price, 0, 1e6);
  return { ...base, base: b };
}
function sanitizePayload(p) {
  if (!p || typeof p !== 'object' || !p.d || typeof p.d !== 'object' || !['r', 'b', 'l'].includes(p.k)) return null;
  return { v: 1, k: p.k, id: safeId(p.id), by: str(p.by, 40) || 'Quelqu’un', d: p.d, src: safeUrl(p.src), mod: !!p.mod,
    av: p.av && note(p.av.r) != null ? { r: note(p.av.r), c: str(p.av.c) } : null, ph: safeImg(p.ph) };
}

const ICONS = {
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5V21h16"/></svg>',
  glass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h14l-7 9z"/><path d="M12 12v8"/><path d="M8 21h8"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/></svg>',
  starO: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  text: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
  pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21v-4L16 4l4 4L7 21z"/></svg>',
  file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>',
  chef: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 13.9A4 4 0 0 1 7.3 6a5 5 0 0 1 9.4 0A4 4 0 0 1 18 13.9V21H6z"/><path d="M6 17h12"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
};

/* =====================================================================
   Stockage : IndexedDB (repli mémoire si indisponible)
   ===================================================================== */
const Store = {
  db: null, mem: new Map(),
  async open() {
    try {
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open(APP_ID, 1);
        r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' });
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    } catch (e) { console.warn('IndexedDB indisponible, stockage en mémoire', e); this.db = null; }
  },
  async all() {
    if (!this.db) return [...this.mem.values()];
    return new Promise((res, rej) => {
      const r = this.db.transaction('items').objectStore('items').getAll();
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  },
  async put(item) {
    item.updatedAt = Date.now();
    if (!this.db) { this.mem.set(item.id, item); return; }
    return new Promise((res, rej) => {
      const t = this.db.transaction('items', 'readwrite'); t.objectStore('items').put(item);
      t.oncomplete = () => res(); t.onerror = () => rej(t.error);
    });
  },
  async raw(item) {
    if (!this.db) { this.mem.set(item.id, item); return; }
    return new Promise((res, rej) => {
      const t = this.db.transaction('items', 'readwrite'); t.objectStore('items').put(item);
      t.oncomplete = () => res(); t.onerror = () => rej(t.error);
    });
  },
  async del(id) {
    if (!this.db) { this.mem.delete(id); return; }
    return new Promise((res, rej) => {
      const t = this.db.transaction('items', 'readwrite'); t.objectStore('items').delete(id);
      t.oncomplete = () => res(); t.onerror = () => rej(t.error);
    });
  },
};
const Prefs = {
  defaults: { name: '', apiKey: '', model: 'claude-haiku-5-5', fs: 'n', theme: 'auto', lastBackup: 0, seeded: false, aisleMap: {}, aisleOrder: [], aisleOrders: {}, store: 'migros' },
  data: null,
  load() { try { this.data = { ...this.defaults, ...JSON.parse(localStorage.getItem(APP_ID + '-prefs') || '{}') }; } catch { this.data = { ...this.defaults }; } },
  get(k) { return this.data[k]; },
  set(k, v) { this.data[k] = v; try { localStorage.setItem(APP_ID + '-prefs', JSON.stringify(this.data)); } catch { } },
};

/* =====================================================================
   État
   ===================================================================== */
const S = { items: [], tab: 'recipes', q: '', rcat: 'all', bcat: 'all', favOnly: false };
/* ---------- Micro-animations ---------- */
const motionOK = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
// Petites étincelles qui jaillissent d'un élément
function sparkle(el, n = 10, colors = ['#f6d365', '#d4a017', '#5fbf9f', '#d2557f', '#7b52b8']) {
  if (!el || !motionOK()) return;
  const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i'); s.className = 'spark';
    const a = (Math.PI * 2 * i) / n + Math.random() * .6, d = 26 + Math.random() * 34;
    s.style.cssText = `left:${cx}px;top:${cy}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px;background:${colors[i % colors.length]};animation-delay:${Math.random() * 60}ms`;
    document.body.appendChild(s); setTimeout(() => s.remove(), 800);
  }
}
function bump(el, cls = 'bump') { if (!el || !motionOK()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const recipes = () => S.items.filter(i => i.kind === 'recipe');
const bottles = () => S.items.filter(i => i.kind === 'bottle');
const byId = (id) => S.items.find(i => i.id === id);
async function save(item) { delete item._tmp; stamp(item); await Store.put(item); const i = S.items.findIndex(x => x.id === item.id); if (i >= 0) S.items[i] = item; else S.items.push(item); markDirty(item.id); }
async function remove(id) { await Store.del(id); S.items = S.items.filter(x => x.id !== id); snaps.delete(id); if (Sync.on) { Sync.dirty.delete(id); Sync.dels.add(id); persistSync(); scheduleSync(200); } }
const eff = (r) => r.current || r.base; // recette affichée : modifiée sinon originale

function rarity(rating) {
  if (rating == null) return null;
  if (rating < 5) return { k: 'commune', label: 'Commune', color: '#9aa0a6' };
  if (rating < 7) return { k: 'peu', label: 'Peu commune', color: '#4caf50' };
  if (rating < 8.5) return { k: 'rare', label: 'Rare', color: '#2f7fd8' };
  if (rating < 9.5) return { k: 'epique', label: 'Épique', color: '#8e44d1' };
  return { k: 'legendaire', label: 'Légendaire', color: '#d4a017' };
}
const fmtNote = (n) => n == null ? '–' : String(n).replace('.', ',');
function householdAvg(b) {
  const notes = [b.mine?.rating, ...(b.others || []).map(o => o.rating)].filter(n => n != null);
  if (!notes.length) return null;
  return Math.round(notes.reduce((a, c) => a + c, 0) / notes.length * 10) / 10;
}

/* =====================================================================
   Ingrédients : texte <-> structure, mise à l'échelle
   ===================================================================== */
const UNITS = ['cuillères à soupe', 'cuillère à soupe', 'cuillères à café', 'cuillère à café', 'c. à soupe', 'c. à café', 'c. à s.', 'c. à c.', 'càs', 'càc', 'cs', 'cc', 'kg', 'mg', 'g', 'dl', 'cl', 'ml', 'l', 'pincées', 'pincée', 'sachets', 'sachet', 'tranches', 'tranche', 'gousses', 'gousse', 'pots', 'pot', 'verres', 'verre', 'bottes', 'botte', 'brins', 'brin', 'feuilles', 'feuille', 'boîtes', 'boîte', 'tasses', 'tasse'];
const FRAC = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3 };
function parseIng(line) {
  line = line.trim().replace(/^[-•*]\s*/, '');
  if (!line) return null;
  const m = line.match(/^(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?|\d*\s*[½¼¾⅓⅔])\s*(.*)$/);
  if (!m) return { qty: null, unit: '', name: line };
  let q = m[1].replace(',', '.').trim(), qty;
  if (/[½¼¾⅓⅔]/.test(q)) { const n = parseFloat(q) || 0; qty = n + FRAC[q.slice(-1)]; }
  else if (q.includes('/')) { const [a, b] = q.split('/').map(Number); qty = a / b; }
  else qty = parseFloat(q);
  let rest = m[2], unit = '';
  for (const u of UNITS) {
    const re = new RegExp('^' + u.replace(/[.]/g, '\\.') + '(?=\\s|$)', 'i');
    if (re.test(rest)) { unit = u; rest = rest.slice(u.length).trim(); break; }
  }
  rest = rest.replace(/^(de |d')/i, '');
  return { qty, unit, name: rest };
}
function fmtQty(v) {
  if (v == null || isNaN(v)) return '';
  const fr = [[.25, '¼'], [1 / 3, '⅓'], [.5, '½'], [2 / 3, '⅔'], [.75, '¾']];
  if (v < 10) {
    const w = Math.floor(v), f = v - w;
    for (const [x, s] of fr) if (Math.abs(f - x) < .04) return (w ? w + ' ' : '') + s;
    return String(Math.round(v * 10) / 10).replace('.', ',');
  }
  return String(Math.round(v));
}
const ingLine = (i, k = 1) => [fmtQty(i.qty == null ? null : i.qty * k), i.unit, i.name].filter(Boolean).join(' ');

/* =====================================================================
   Photos : compression ~200 Ko
   ===================================================================== */
function fileToDataURL(file) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); }); }
async function compressImage(src, maxSide = 1200, target = 220_000) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  let w = img.naturalWidth, h = img.naturalHeight; const k = Math.min(1, maxSide / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
  let q = .8, out = c.toDataURL('image/jpeg', q);
  while (out.length * .75 > target && q > .4) { q -= .1; out = c.toDataURL('image/jpeg', q); }
  return out;
}
// Écran « photos » : prendre une ou plusieurs photos (ex. avant + arrière de l'étiquette, ou 2 captures d'écran)
function multiPhoto({ title, hint, max = 4, go = 'Analyser' }) {
  return new Promise(res => {
    const shots = []; let done = false;
    const el = sheet(`<h2>${esc(title)}</h2><p style="margin-top:0;color:var(--muted)">${esc(hint)}</p>
      <div id="mp" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"></div>
      <div style="display:flex;gap:10px"><button class="big-btn sec" data-cam>${ICONS.camera} Photo</button><button class="big-btn sec" data-gal>Galerie</button></div>
      <button class="big-btn" data-go style="margin-top:12px" disabled>${esc(go)}</button>`, () => { if (!done) res(null); });
    const draw = () => {
      el.querySelector('#mp').innerHTML = shots.map((s, i) => `<div style="position:relative;width:76px;height:76px;border-radius:12px;overflow:hidden;background:var(--surface2)"><img src="${s}" style="width:100%;height:100%;object-fit:cover"><span style="position:absolute;left:4px;top:4px;background:rgba(0,0,0,.6);color:#fff;font-size:.75rem;font-weight:700;border-radius:8px;padding:1px 6px">${i + 1}</span></div>`).join('') || '<span style="color:var(--muted)">Aucune photo pour l’instant</span>';
      const g = el.querySelector('[data-go]'); g.disabled = !shots.length; g.style.opacity = shots.length ? 1 : .4;
      el.querySelectorAll('[data-cam],[data-gal]').forEach(b => { b.disabled = shots.length >= max; b.style.opacity = shots.length >= max ? .4 : 1; });
    };
    const add = async (cap) => { const p = await pickImage(cap); if (p) { shots.push(p); draw(); } };
    el.querySelector('[data-cam]').onclick = () => add(true);
    el.querySelector('[data-gal]').onclick = () => add(false);
    el.querySelector('[data-go]').onclick = () => { if (!shots.length) return; done = true; closeTop(); res(shots); };
    draw();
  });
}
function pickImage(capture) {
  return new Promise((res) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; if (capture) inp.capture = 'environment';
    inp.onchange = async () => { const f = inp.files[0]; if (!f) return res(null); try { res(await compressImage(await fileToDataURL(f))); } catch { toast('Image illisible'); res(null); } };
    inp.click();
  });
}

/* =====================================================================
   Claude : import intelligent
   ===================================================================== */
const RECIPE_SCHEMA = `{
  "title": "string",
  "category": "entree | plat | dessert | boisson | autre",
  "servings": number | null,
  "prepMin": number | null,
  "cookMin": number | null,
  "difficulty": "Facile | Moyen | Difficile",
  "ingredients": [{"qty": number | null, "unit": "string (g, kg, ml, cl, l, c. à s., c. à c., pincée… ou vide)", "name": "string"}],
  "steps": ["string"],
  "tags": ["string"],
  "notes": "string"
}`;
const BOTTLE_SCHEMA = `{
  "name": "string",
  "category": "gin | rhum | whisky | sirop | liqueur | autre",
  "brand": "string (distillerie ou marque)",
  "country": "string",
  "abv": number | null,
  "description": "string (2-3 phrases de notes de dégustation, en français)",
  "extra": {"botanicals": "", "tonic": "", "garnish": "", "age": "", "origin": "", "spiced": "", "peated": "", "cask": "", "flavor": "", "usage": ""}
}`;
const SYS_RECIPE = `Tu extrais des recettes de cuisine. Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, selon ce schéma :
${RECIPE_SCHEMA}
Règles : tout en français (traduis si besoin). Système métrique (convertis cups, oz, °F). Une étape = une action claire. Quantités numériques (0.5, pas "1/2"). N'invente rien : laisse null ou vide ce qui manque. Si le contenu n'est pas une recette, renvoie {"error": "explication courte"}.`;
const SYS_BOTTLE = `Tu identifies des boissons (gin, rhum, whisky, sirop, liqueur…) à partir d'une photo d'étiquette ou d'un texte. Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, selon ce schéma :
${BOTTLE_SCHEMA}
Dans "extra", ne remplis que les champs pertinents pour la catégorie. Ce que tu lis sur l'étiquette prime ; complète avec tes connaissances seulement si tu es sûr. Si ce n'est pas une boisson, renvoie {"error": "explication courte"}.`;

async function askClaude({ system, content, useFetch = false }) {
  if (Sync.on) return askClaudeNas({ system, content, useFetch });
  const key = Prefs.get('apiKey');
  if (!key) throw new Error('NOKEY');
  const headers = {
    'content-type': 'application/json',
    'x-api-key': key,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  if (useFetch) headers['anthropic-beta'] = 'web-fetch-2025-09-10';
  const messages = [{ role: 'user', content }];
  const body = { model: Prefs.get('model') || 'claude-haiku-5-5', max_tokens: 4000, system, messages };
  if (useFetch) body.tools = [{ type: 'web_fetch_20250910', name: 'web_fetch', max_uses: 3, max_content_tokens: 40000 }];
  let data;
  for (let turn = 0; turn < 4; turn++) {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body) });
    data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data?.error?.message || ('Erreur ' + r.status));
    if (data.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: data.content }); continue; }
    break;
  }
  const fetchErr = (data.content || []).find(b => b.type === 'web_fetch_tool_result' && b.content?.type === 'web_fetch_tool_error');
  const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  const a = text.indexOf('{'), z = text.lastIndexOf('}');
  if (a < 0 || z < a) throw new Error(fetchErr ? 'Ce site refuse la lecture automatique (' + fetchErr.content.error_code + ').' : 'Réponse illisible, réessayez.');
  const json = JSON.parse(text.slice(a, z + 1));
  if (json.error) throw new Error(json.error);
  return json;
}
async function askClaudeNas({ system, content, useFetch }) {
  if (!Sync.claude) throw new Error('Aucune clé Claude n’est configurée sur le NAS.');
  const messages = [{ role: 'user', content }];
  const body = { max_tokens: 4000, system, messages };
  if (useFetch) body.tools = [{ type: 'web_fetch_20250910', name: 'web_fetch', max_uses: 3, max_content_tokens: 40000 }];
  let data;
  for (let turn = 0; turn < 4; turn++) {
    let r; try { r = await fetch('api/claude', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
    catch { throw new Error('Pas de connexion au NAS. Vérifiez que Tailscale est activé.'); }
    data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data?.error?.message || ('Erreur ' + r.status));
    if (data.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: data.content }); continue; }
    break;
  }
  const fetchErr = (data.content || []).find(b => b.type === 'web_fetch_tool_result' && b.content?.type === 'web_fetch_tool_error');
  const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  const a = text.indexOf('{'), z = text.lastIndexOf('}');
  if (a < 0 || z < a) throw new Error(fetchErr ? 'Ce site refuse la lecture automatique (' + fetchErr.content.error_code + ').' : 'Réponse illisible, réessayez.');
  const json = JSON.parse(text.slice(a, z + 1));
  if (json.error) throw new Error(json.error);
  return json;
}
const imgBlock = (dataUrl) => ({ type: 'image', source: { type: 'base64', media_type: dataUrl.slice(5, dataUrl.indexOf(';')), data: dataUrl.split(',')[1] } });

function cleanRecipe(j) {
  return {
    title: str(j.title, 200) || 'Recette sans titre',
    category: Object.hasOwn(RECIPE_CATS, j.category) ? j.category : 'autre',
    servings: num(j.servings, 1, 1000), prepMin: num(j.prepMin, 0, 10000), cookMin: num(j.cookMin, 0, 10000),
    difficulty: DIFFS.includes(j.difficulty) ? j.difficulty : 'Facile',
    ingredients: (Array.isArray(j.ingredients) ? j.ingredients : []).filter(i => i && i.name).slice(0, 200).map(i => ({ qty: num(i.qty, 0, 1e6), unit: str(i.unit, 40), name: str(i.name, 300) })),
    steps: (Array.isArray(j.steps) ? j.steps : []).filter(Boolean).slice(0, 200).map(x => str(x, 3000)), tags: (Array.isArray(j.tags) ? j.tags : []).slice(0, 30).map(x => str(x, 40)), notes: str(j.notes),
  };
}
function cleanBottle(j) {
  const cat = Object.hasOwn(BAR_CATS, j.category) ? j.category : 'autre';
  const extra = {}; for (const [k] of BAR_CATS[cat].extra) extra[k] = str(j.extra?.[k], 300);
  return { name: str(j.name, 200), category: cat, brand: str(j.brand, 200), country: str(j.country, 100), abv: num(j.abv, 0, 100), description: str(j.description), price: null, extra };
}

/* =====================================================================
   Échange : carte -> lien compressé / QR / fichier
   ===================================================================== */
const b64u = {
  enc(bytes) { let s = ''; bytes.forEach(b => s += String.fromCharCode(b)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec(str) { str = str.replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '='; return Uint8Array.from(atob(str), c => c.charCodeAt(0)); },
};
async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
async function packPayload(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream !== 'undefined') return 'z' + b64u.enc(await pipe(raw, new CompressionStream('deflate-raw')));
  return 'j' + b64u.enc(raw);
}
async function unpackPayload(s) {
  const bytes = b64u.dec(s.slice(1));
  const raw = s[0] === 'z' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : bytes;
  return JSON.parse(new TextDecoder().decode(raw));
}
const appBase = () => location.href.split('#')[0].split('?')[0];

function cardPayload(item, withAvis, ph) {
  const by = Prefs.get('name') || 'Quelqu’un';
  if (item.kind === 'recipe') {
    const p = { v: 1, k: 'r', id: item.id, by, d: eff(item), src: item.sourceUrl || '' };
    if (item.current) p.mod = 1;
    if (withAvis && item.mine?.rating != null) p.av = { r: item.mine.rating, c: item.mine.comment || '' };
    if (ph) p.ph = ph;
    return p;
  }
  const p = { v: 1, k: 'b', id: item.id, by, d: item.base };
  if (withAvis && item.mine?.rating != null) p.av = { r: item.mine.rating, c: item.mine.comment || '' };
  if (ph) p.ph = ph;
  return p;
}

async function handleIncoming(p, photo) {
  p = sanitizePayload(p); photo = safeImg(photo) || p?.ph || null;
  if (!p) { toast('Carte invalide'); return; }
  if (p.k === 'r') return incomingRecipe(p, photo);
  if (p.k === 'b') return incomingBottle(p, photo);
  if (p.k === 'l') return incomingList(p);
}
async function incomingRecipe(p, photo) {
  const d = cleanRecipe(p.d);
  const same = byId(p.id) || (p.src && recipes().find(r => r.sourceUrl && r.sourceUrl === p.src));
  const make = (id) => ({
    id, kind: 'recipe', createdAt: Date.now(), base: d, current: null, photo: photo || null, sourceUrl: p.src || '',
    favorite: false, origin: { author: p.by, fromId: p.id, title: d.title }, mine: { rating: null, comment: '', tastedAt: '' }, others: [],
  });
  const choice = await previewSheet({
    title: 'Recette reçue de ' + p.by,
    body: `<div class="draft-note"><b>${esc(d.title)}</b><br>${d.ingredients.length} ingrédients · ${d.steps.length} étapes${p.mod ? ' · version modifiée par ' + esc(p.by) : ''}${p.av ? `<br>Avis de ${esc(p.by)} : <b>${fmtNote(p.av.r)}/10</b>${p.av.c ? ' — « ' + esc(p.av.c) + ' »' : ''}` : ''}</div>`
      + (same ? `<p class="warn">Vous avez déjà « ${esc(eff(same).title)} ».</p>` : ''),
    actions: same ? [['replace', 'Remplacer la mienne'], ['both', 'Garder les deux'], ['ignore', 'Ignorer', 'sec']] : [['add', 'Ajouter à mes recettes'], ['ignore', 'Annuler', 'sec']],
  });
  if (choice === 'ignore' || !choice) return;
  let item;
  if (choice === 'replace') { item = { ...same, base: d, current: null, origin: { author: p.by, fromId: p.id, title: d.title } }; if (photo) item.photo = photo; }
  else item = make(choice === 'both' || byId(p.id) ? uid() : p.id);
  if (p.av) { item.others = (item.others || []).filter(o => o.author !== p.by); item.others.push({ author: p.by, rating: p.av.r, comment: p.av.c, at: today() }); }
  await save(item); toast('Recette ajoutée'); render(); openRecipe(item.id);
}
async function incomingBottle(p, photo) {
  const d = cleanBottle({ ...p.d, extra: p.d.extra });
  d.price = num(p.d.price, 0, 1e6);
  const same = byId(p.id) || bottles().find(b => norm(b.base.name) === norm(d.name) && norm(b.base.brand) === norm(d.brand));
  const avisTxt = p.av ? `<br>Avis de ${esc(p.by)} : <b>${fmtNote(p.av.r)}/10</b>${p.av.c ? ' — « ' + esc(p.av.c) + ' »' : ''}` : '';
  const choice = await previewSheet({
    title: 'Bouteille reçue de ' + p.by,
    body: `<div class="draft-note"><b>${esc(d.name)}</b> · ${esc(BAR_CATS[d.category].label)}${d.brand ? ' · ' + esc(d.brand) : ''}${avisTxt}</div>`
      + (same ? `<p class="warn">Vous avez déjà cette bouteille.${p.av ? ' L’avis de ' + esc(p.by) + ' sera ajouté à votre carte.' : ''}</p>` : ''),
    actions: same ? [['merge', p.av ? 'Ajouter son avis' : 'OK'], ['ignore', 'Ignorer', 'sec']] : [['add', 'Ajouter à mon bar'], ['ignore', 'Annuler', 'sec']],
  });
  if (choice === 'ignore' || !choice) return;
  let item;
  if (same) {
    item = same;
  } else {
    item = { id: p.id && !byId(p.id) ? p.id : uid(), kind: 'bottle', createdAt: Date.now(), base: d, photo: photo || null, mine: { rating: null, comment: '', tastedAt: '' }, others: [], origin: { author: p.by } };
  }
  if (p.av) {
    item.others = (item.others || []).filter(o => o.author !== p.by);
    item.others.push({ author: p.by, rating: p.av.r, comment: p.av.c, at: today() });
  }
  if (photo && !item.photo) item.photo = photo;
  await save(item); toast(same ? 'Avis ajouté' : 'Bouteille ajoutée'); render(); openBottle(item.id);
}

/* ---------- Import de plusieurs cartes d'un coup (galerie, ou plusieurs fichiers partagés) ---------- */
function analyzeCard(raw) {
  const p = sanitizePayload(raw); if (!p || p.k === 'l') return null;
  if (p.k === 'r') { const d = cleanRecipe(p.d); return { p, kind: 'r', title: d.title, same: byId(p.id) || (p.src && recipes().find(r => r.sourceUrl === p.src)) || null }; }
  const d = cleanBottle({ ...p.d }); return { p, kind: 'b', title: d.name, same: byId(p.id) || bottles().find(b => norm(b.base.name) === norm(d.name) && norm(b.base.brand) === norm(d.brand)) || null };
}
function addAvis(item, p) {
  if (!p.av) return;
  item.others = (item.others || []).filter(o => o.author !== p.by);
  item.others.push({ author: p.by, rating: p.av.r, comment: p.av.c, at: today() });
}
async function applyCard(a, photo) {
  const p = a.p; photo = safeImg(photo);
  let item;
  if (a.kind === 'r') {
    const d = cleanRecipe(p.d);
    if (a.same) { item = { ...a.same, base: d, current: null, origin: { author: p.by, fromId: p.id, title: d.title } }; if (photo) item.photo = photo; }
    else item = { id: byId(p.id) ? uid() : p.id, kind: 'recipe', createdAt: Date.now(), base: d, current: null, photo: photo || null, sourceUrl: p.src || '', favorite: false,
      origin: { author: p.by, fromId: p.id, title: d.title }, mine: { rating: null, comment: '', tastedAt: '' }, others: [] };
  } else {
    const d = cleanBottle({ ...p.d }); d.price = num(p.d.price, 0, 1e6);
    item = a.same || { id: byId(p.id) ? uid() : p.id, kind: 'bottle', createdAt: Date.now(), base: d, photo: null, mine: { rating: null, comment: '', tastedAt: '' }, others: [], origin: { author: p.by } };
    if (photo && !item.photo) item.photo = photo;
  }
  addAvis(item, p);
  await save(item); return item;
}
async function readAnyCard(b) {
  if ((b.type || '').startsWith('image/')) return readCardImage(b);
  const data = parseTitiText(await b.text());
  if (data.app !== APP_ID || data.type !== 'carte') return null;
  return { p: data.payload, photo: data.photo };
}
async function receiveMany(blobs) {
  const found = [], bad = [];
  const ok = await withLoading(`Lecture de ${blobs.length} éléments…`, async () => {
    for (const b of blobs) {
      try { const r = await readAnyCard(b); const a = r && analyzeCard(r.p); if (a) found.push({ a, photo: r.photo }); else bad.push(b.name || 'élément'); }
      catch { bad.push(b.name || 'élément'); }
    }
    return true;
  });
  if (!ok) return;
  if (!found.length) return previewSheet({ title: 'Aucune carte reconnue', body: '<p>Ces éléments ne sont pas des cartes Titi-Sti.</p>', actions: [['ok', 'OK', 'sec']] });
  const label = (x) => {
    const a = x.a, by = esc(a.p.by);
    if (!a.same) return `Nouvelle · de ${by}${a.p.av ? ` · ${fmtNote(a.p.av.r)}/10` : ''}`;
    if (a.kind === 'b') return a.p.av ? `Déjà dans le bar · ajoute l’avis de ${by} (${fmtNote(a.p.av.r)}/10)` : 'Déjà dans le bar';
    return 'Déjà dans vos recettes · cochez pour la remplacer';
  };
  const el = sheet(`<h2>${found.length} carte${found.length > 1 ? 's' : ''} reçue${found.length > 1 ? 's' : ''}</h2>
    <div style="display:flex;flex-direction:column;gap:8px">${found.map((x, i) => `<label class="menu-item" style="margin:0;cursor:pointer">
      <input type="checkbox" data-i="${i}" ${(!x.a.same || (x.a.kind === 'b' && x.a.p.av)) ? 'checked' : ''} style="width:24px;height:24px;accent-color:var(--accent);flex:none">
      <span style="flex:1;min-width:0">${x.a.kind === 'r' ? '🍽️' : '🍸'} <b>${esc(x.a.title)}</b>${x.photo ? ' 📷' : ''}<small>${label(x)}</small></span></label>`).join('')}</div>
    ${bad.length ? `<p class="warn" style="margin-top:10px">${bad.length} élément(s) ignoré(s) : pas une carte Titi-Sti.</p>` : ''}
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:14px"><button class="big-btn" data-go>Ajouter la sélection</button><button class="big-btn sec" data-no>Annuler</button></div>`);
  el.querySelector('[data-no]').onclick = () => closeTop();
  el.querySelector('[data-go]').onclick = async () => {
    const picked = [...el.querySelectorAll('[data-i]')].filter(c => c.checked).map(c => found[+c.dataset.i]);
    closeTop();
    let n = 0; for (const x of picked) { try { await applyCard(x.a, x.photo); n++; } catch (e) { console.error(e); } }
    render(); toast(n ? `${n} carte${n > 1 ? 's' : ''} ajoutée${n > 1 ? 's' : ''}` : 'Rien n’a été ajouté');
  };
}

/* =====================================================================
   Synchronisation avec le NAS (base commune). Sans NAS : mode local comme avant.
   - Chaque modification est horodatée par partie (fiche, ma note, mon favori, chaque article de liste)
     pour que les modifications de l'un n'écrasent pas celles de l'autre.
   - Copie locale (IndexedDB) : l'appli marche hors connexion, les envois partent au retour du réseau.
   ===================================================================== */
const Sync = { on: false, users: [], claude: false, rev: 0, dirty: new Set(), dels: new Set(), gen: new Map(), busy: false, ok: true, timer: null, needRender: false };
const snaps = new Map();
const me = () => Prefs.get('user') || Prefs.get('name') || '';
// Avis « extérieurs » (reçus par carte d'un ami) = auteurs qui ne sont pas des comptes Titi-Sti
const isHousehold = (it, author) => Sync.users.some(u => u.toLowerCase() === String(author).toLowerCase()) || Object.keys(it.ratings || {}).some(u => u.toLowerCase() === String(author).toLowerCase());
const extOf = (it) => (it.others || []).filter(o => !isHousehold(it, o.author));
function snapOf(it) {
  const { mine, others, favorite, ratings, favs, ext, updatedAt, baseU, mineU, favU, gone, items, plan, ...base } = it;
  return {
    base: JSON.stringify({ ...base, others: extOf(it) }),
    mine: JSON.stringify(mine || null), fav: !!favorite,
    entries: it.kind === 'list' ? new Map([...(items || []), ...(plan || [])].map(e => { const { u, ...r } = e; return [e.id, JSON.stringify(r)]; })) : null,
  };
}
function stamp(it) {
  const now = Date.now(), old = snaps.get(it.id), cur = snapOf(it);
  if (!old || old.base !== cur.base) it.baseU = now;
  if (it.kind !== 'list') { if (!old || old.mine !== cur.mine) it.mineU = now; if (!old || old.fav !== cur.fav) it.favU = now; }
  if (it.kind === 'list') {
    it.gone = it.gone || {};
    for (const e of [...(it.items || []), ...(it.plan || [])]) if (!old || old.entries.get(e.id) !== cur.entries.get(e.id) || !e.u) e.u = now;
    if (old) for (const id of old.entries.keys()) if (!cur.entries.has(id)) it.gone[id] = now;
  }
  snaps.set(it.id, snapOf(it));
}
function toServer(it) {
  const o = clone(it), u = me();
  if (it.kind !== 'list') {
    o.ratings = { ...(it.ratings || {}) }; if (u) o.ratings[u] = { ...(it.mine || {}), u: it.mineU || 0 };
    o.favs = { ...(it.favs || {}) }; if (u && it.kind === 'recipe') o.favs[u] = { v: !!it.favorite, u: it.favU || 0 };
    o.ext = extOf(it);
    delete o.mine; delete o.others; delete o.favorite; delete o.mineU; delete o.favU;
  }
  if (!o.baseU) o.baseU = it.updatedAt || 1;
  return o;
}
function fromServer(o) {
  const it = { ...o }, u = me();
  if (o.kind !== 'list') {
    const r = o.ratings || {}, mine = r[u];
    it.mine = { rating: mine?.rating ?? null, comment: mine?.comment || '', tastedAt: mine?.tastedAt || '' }; it.mineU = mine?.u || 0;
    it.others = [...Object.entries(r).filter(([k, v]) => k !== u && v && v.rating != null).map(([k, v]) => ({ author: k, rating: v.rating, comment: v.comment || '', at: v.tastedAt || '' })), ...(o.ext || [])];
    it.favorite = !!(o.favs || {})[u]?.v; it.favU = (o.favs || {})[u]?.u || 0;
  }
  return it;
}
function applyServer(o) {
  const it = fromServer(o), cur = byId(o.id);
  if (cur) { for (const k of Object.keys(cur)) if (!(k in it)) delete cur[k]; Object.assign(cur, it); }
  else S.items.push(it);
  const obj = cur || it;
  Store.raw(obj); snaps.set(obj.id, snapOf(obj));
}
function removeLocal(id) { S.items = S.items.filter(x => x.id !== id); Store.del(id); snaps.delete(id); }
function persistSync() { Prefs.set('syncRev', Sync.rev); Prefs.set('syncDirty', [...Sync.dirty]); Prefs.set('syncDels', [...Sync.dels]); }
function markDirty(id) { if (!Sync.on) return; Sync.dirty.add(id); Sync.gen.set(id, (Sync.gen.get(id) || 0) + 1); persistSync(); scheduleSync(400); }
function scheduleSync(ms = 400) { clearTimeout(Sync.timer); Sync.timer = setTimeout(syncNow, ms); }
function setSyncOk(ok) {
  if (Sync.ok === ok) return; Sync.ok = ok;
  document.body.classList.toggle('offline', !ok);
}
function maybeRender() {
  const a = document.activeElement;
  if (a && $('#main').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) { Sync.needRender = true; return; }
  Sync.needRender = false; render();
}
async function syncNow() {
  if (!Sync.on || Sync.busy) return;
  Sync.busy = true; let changed = false;
  try {
    for (const id of [...Sync.dels]) { const r = await fetch('api/items/' + encodeURIComponent(id), { method: 'DELETE' }); if (r.ok) Sync.dels.delete(id); else throw new Error('del'); }
    const ids = [...Sync.dirty];
    for (let i = 0; i < ids.length; i += 15) {
      const chunk = ids.slice(i, i + 15), gens = new Map(chunk.map(id => [id, Sync.gen.get(id)]));
      const items = chunk.map(byId).filter(Boolean).map(toServer);
      const r = await fetch('api/items', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }) });
      if (!r.ok) throw new Error('push ' + r.status);
      const j = await r.json();
      for (const id of chunk) if (Sync.gen.get(id) === gens.get(id)) Sync.dirty.delete(id);
      for (const o of j.items || []) if (!Sync.dirty.has(o.id)) { applyServer(o); changed = true; }
      for (const id of chunk) if (!byId(id)) Sync.dirty.delete(id);
    }
    let more = true;
    while (more) {
      const r = await fetch('api/changes?since=' + Sync.rev, { cache: 'no-store' });
      if (!r.ok) throw new Error('pull ' + r.status);
      const j = await r.json();
      for (const o of j.items) {
        if (Sync.dirty.has(o.id) || Sync.dels.has(o.id)) continue;
        if (o.deleted) { if (byId(o.id)) { removeLocal(o.id); changed = true; } }
        else { const before = JSON.stringify(byId(o.id) || null); applyServer(o); if (JSON.stringify(byId(o.id)) !== before) changed = true; }
      }
      Sync.rev = j.rev; more = j.more;
    }
    persistSync(); setSyncOk(true);
  } catch (e) { console.warn('sync', e); persistSync(); setSyncOk(false); }
  finally {
    Sync.busy = false;
    if (changed) maybeRender();
    if (Sync.dirty.size || Sync.dels.size) scheduleSync(Sync.ok ? 1500 : 8000);
  }
}
async function initSync() {
  try {
    const r = await fetch('api/config', { cache: 'no-store' });
    if (!r.ok) throw 0;
    const c = await r.json(); if (!Array.isArray(c.users)) throw 0;
    Prefs.set('server', { users: c.users, claude: !!c.claude, model: c.model, keyHint: c.keyHint || '' });
  } catch {
    // Hors ligne mais déjà connu comme appli NAS : on reste en mode NAS avec la copie locale
    if (!Prefs.get('server')) return false;
    setSyncOk(false);
  }
  const c = Prefs.get('server');
  Sync.on = true; Sync.users = c.users; Sync.claude = c.claude;
  Sync.rev = +Prefs.get('syncRev') || 0;
  Sync.dirty = new Set(Prefs.get('syncDirty') || []); Sync.dels = new Set(Prefs.get('syncDels') || []);
  for (const id of Sync.dirty) Sync.gen.set(id, 1);
  document.addEventListener('focusout', () => setTimeout(() => { if (Sync.needRender) maybeRender(); }, 50));
  addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 5000);
  return true;
}
function askUser() {
  return new Promise(res => {
    const el = sheet(`<h2>Bienvenue dans Titi-Sti 👋</h2>
      ${Sync.users.length ? `<p style="margin-top:0">Qui êtes-vous ?</p><div style="display:flex;flex-direction:column;gap:10px">${Sync.users.map(u => `<button class="big-btn" data-u="${esc(u)}">${esc(u)}</button>`).join('')}</div>
        <div class="section-label" style="padding:18px 0 8px">Pas dans la liste ?</div>` : `<p style="margin-top:0">Tapez votre prénom pour créer votre compte. Il sert à séparer vos notes et vos favoris.</p>`}
      <form data-new style="display:flex;gap:8px"><input id="nu" placeholder="Votre prénom" autocomplete="given-name" maxlength="30" style="flex:1;min-width:0;border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:13px;font-size:1.05rem">
        <button class="big-btn" style="width:auto;padding:12px 16px">C’est parti</button></form>`, () => res());
    const choose = (u) => {
      Prefs.set('user', u); Prefs.set('name', u);
      for (const it of S.items) if (it.kind !== 'list') { const f = fromServer(toServerRaw(it)); Object.assign(it, f); snaps.set(it.id, snapOf(it)); }
      closeTop(); render(); toast('Bonjour ' + u + ' !');
    };
    el.querySelectorAll('[data-u]').forEach(b => b.onclick = () => choose(b.dataset.u));
    el.querySelector('[data-new]').onsubmit = async (e) => {
      e.preventDefault(); const v = el.querySelector('#nu').value.trim(); if (!v) return toast('Tapez votre prénom');
      try {
        const r = await fetch('api/users', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: v }) });
        const j = await r.json(); if (!r.ok) return toast(j.error || 'Prénom refusé');
        Sync.users = j.users; Prefs.set('server', { ...(Prefs.get('server') || {}), users: j.users });
        choose(j.name);
      } catch { toast('Pas de connexion au NAS'); }
    };
  });
}
// Avant le choix du prénom, les données locales viennent du serveur : on les reconvertit avec le bon prénom
function toServerRaw(it) { const o = { ...it }; delete o.mine; delete o.others; delete o.favorite; return o; }
// Import d'une ancienne sauvegarde (téléphone) dans la base commune, sans doublons
async function importIntoShared(items) {
  let added = 0, merged = 0;
  for (const raw of items) {
    const it = sanitizeItem(raw); if (!it) continue;
    let ex = byId(it.id);
    if (!ex && it.kind === 'recipe') ex = recipes().find(r => (it.sourceUrl && r.sourceUrl === it.sourceUrl) || norm(eff(r).title) === norm(eff(it).title));
    if (!ex && it.kind === 'bottle') ex = bottles().find(b => norm(b.base.name) === norm(it.base.name) && norm(b.base.brand) === norm(it.base.brand));
    if (it.kind === 'list') { if (byId(it.id)) it.id = 'list-' + uid(); ex = null; }
    if (ex && ex.kind === it.kind) {
      if (ex.mine?.rating == null && it.mine?.rating != null) ex.mine = it.mine;
      if (it.favorite) ex.favorite = true;
      if (!ex.photo && it.photo) ex.photo = it.photo;
      const ext = extOf(it).filter(o => !(ex.others || []).some(x => x.author === o.author));
      if (ext.length) ex.others = [...(ex.others || []), ...ext];
      await save(ex); merged++;
    } else { await save(it); added++; }
  }
  return { added, merged };
}

/* =====================================================================
   Navigation : écrans empilés + bouton retour Android
   ===================================================================== */
// Une seule entrée d'historique « sentinelle » : le bouton retour d'Android ferme l'écran du dessus.
// Quand aucun écran n'est ouvert, l'entrée reste en place (un retour de plus pour quitter l'appli).
const stack = [];
let armed = false, ignorePop = 0;
function arm() { if (!armed) { try { history.pushState({ rb: 1 }, ''); armed = true; } catch { } } }
function disarm() { /* on garde l'entrée sentinelle : pas de history.back() programmatique (fiable sur Android) */ }
function pushScreen(el, onClose) { document.body.appendChild(el); stack.push({ el, onClose }); arm(); }
function replaceTop(el, onClose) {
  const top = stack.at(-1); if (!top) return pushScreen(el, onClose);
  top.onClose && top.onClose(); top.el.replaceWith(el); top.el = el; top.onClose = onClose;
}
function closeTop(fromPop) {
  const s = stack.pop(); if (!s) return;
  s.el.remove(); s.onClose && s.onClose();
  if (fromPop) { armed = false; if (stack.length) arm(); }
  else if (!stack.length) disarm();
}
window.addEventListener('popstate', () => { if (ignorePop > 0) { ignorePop--; return; } if (stack.length) closeTop(true); else armed = false; });
function closeAll() { while (stack.length) { const s = stack.pop(); s.el.remove(); s.onClose && s.onClose(); } disarm(); }

function screen(title, inner, actions = '') {
  const el = document.createElement('div'); el.className = 'screen';
  el.innerHTML = `<div class="screen-bar"><button class="icon-btn" data-back aria-label="Retour">${ICONS.back}</button><h2>${esc(title)}</h2>${actions}</div>${inner}`;
  el.querySelector('[data-back]').onclick = () => closeTop();
  return el;
}
// Dernier bouton touché : les menus « sortent » de lui (origin-aware)
let lastTap = { el: null, t: 0 };
addEventListener('pointerdown', e => { const b = e.target.closest?.('button,.c-text,[data-grip]'); if (b) lastTap = { el: b, t: Date.now() }; }, true);
function sheet(inner, onClose) {
  const el = document.createElement('div'); el.className = 'backdrop';
  el.innerHTML = `<div class="sheet"><div class="grab"></div>${inner}</div>`;
  el.addEventListener('click', e => { if (e.target === el) closeTop(); });
  pushScreen(el, onClose);
  const sh = el.firstElementChild, src = lastTap.el;
  if (src && Date.now() - lastTap.t < 900 && src.isConnected && !sh.contains(src) && motionOK()) {
    const o = src.getBoundingClientRect(), r = sh.getBoundingClientRect();
    if (o.width) { sh.style.transformOrigin = `${o.left + o.width / 2 - r.left}px ${o.top + o.height / 2 - r.top}px`; sh.classList.add('from-origin'); }
    if (src.id === 'fab') { src.classList.add('open'); const off = () => src.classList.remove('open'); const prev = stack.at(-1).onClose; stack.at(-1).onClose = () => { off(); prev && prev(); }; }
  }
  return el;
}
function previewSheet({ title, body, actions }) {
  return new Promise(res => {
    let done = false;
    const el = sheet(`<h2>${esc(title)}</h2>${body}<div style="display:flex;flex-direction:column;gap:10px;margin-top:14px">${actions.map(([k, l, c]) => `<button class="big-btn ${c || ''}" data-a="${k}">${esc(l)}</button>`).join('')}</div>`, () => { if (!done) res(null); });
    el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { done = true; res(b.dataset.a); closeTop(); });
  });
}
function confirmSheet(msg, okLabel = 'Confirmer', danger = true) {
  return previewSheet({ title: msg, body: '', actions: [['ok', okLabel, danger ? 'danger' : ''], ['no', 'Annuler', 'sec']] }).then(a => a === 'ok');
}
let toastT;
function toast(msg, action) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast' + (action ? ' has-act' : ''); t.textContent = msg; document.body.appendChild(t);
  if (action) { const b = document.createElement('button'); b.textContent = action.label; b.onclick = () => { t.remove(); action.fn(); }; t.appendChild(b); }
  clearTimeout(toastT); toastT = setTimeout(() => t.remove(), action ? 4500 : 2600);
}

/* =====================================================================
   Rendu principal (onglets)
   ===================================================================== */
// 1 · Onglet qui glisse : le bord avant part en premier, l'arrière rattrape
let tabIdx = -1;
function moveTabInd() {
  const nav = document.querySelector('.tabbar'); if (!nav) return;
  let ind = nav.querySelector('.tab-ind'); if (!ind) { ind = document.createElement('span'); ind.className = 'tab-ind'; nav.prepend(ind); }
  const btns = [...nav.querySelectorAll('button')], i = btns.findIndex(b => b.dataset.tab === S.tab), b = btns[i]; if (!b) return;
  const nr = nav.getBoundingClientRect(), r = b.getBoundingClientRect();
  const L = r.left - nr.left, R = nr.right - r.right;
  ind.classList.toggle('to-right', i > tabIdx); ind.classList.toggle('to-left', i < tabIdx);
  if (tabIdx < 0) ind.classList.add('instant');
  ind.style.left = L + 'px'; ind.style.right = R + 'px'; ind.style.top = (r.top - nr.top) + 'px'; ind.style.height = r.height + 'px';
  if (tabIdx < 0) { void ind.offsetWidth; ind.classList.remove('instant'); }
  tabIdx = i;
}
addEventListener('resize', () => { tabIdx = -1; moveTabInd(); });
function render() {
  document.body.dataset.tab = S.tab;
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
  moveTabInd();
  $('#fab').classList.toggle('hidden', S.tab === 'courses');
  const main = $('#main');
  if (S.tab === 'recipes') main.innerHTML = renderRecipes();
  else if (S.tab === 'bar') main.innerHTML = renderBar();
  else main.innerHTML = renderCourses();
  bindMain();
}

function recipeCard(r, i = 0) {
  const d = eff(r), c = RECIPE_CATS[d.category] || RECIPE_CATS.autre;
  const t = (d.prepMin || 0) + (d.cookMin || 0);
  const rr = rarity(r.mine?.rating);
  return `<button class="card ${rr ? 'r-' + rr.k : ''}" style="--cat:${c.color};--i:${Math.min(i, 12)}" data-open-r="${r.id}">
    <span class="card-tag">${esc(c.label)}</span>${r.mine?.rating != null ? `<span class="card-score">${fmtNote(r.mine.rating)}</span>` : ''}
    <div class="card-inner"><div class="card-photo">${r.photo ? `<img src="${r.photo}" alt="" loading="lazy">` : esc(d.title[0] || '?')}</div>
    <div class="card-body"><div class="card-title">${r.favorite ? '<span style="color:#e0a800">★</span> ' : ''}${esc(d.title)}</div>
    <div class="card-meta">${t ? `<span>⏱ ${t} min</span>` : ''}<span>${esc(d.difficulty)}</span>${r.current ? '<span class="badge-mod">Modifiée</span>' : ''}</div>
    ${rr ? `<div class="rarity" style="--r:${rr.color}">${rr.label}</div>` : ''}</div></div></button>`;
}
function podium(top, kind) {
  const pod = (it, n) => {
    if (!it) return `<div class="pod p${n}"></div>`;
    const isR = kind === 'r', name = isR ? eff(it).title : it.base.name;
    const col = isR ? (RECIPE_CATS[eff(it).category] || RECIPE_CATS.autre).color : BAR_CATS[it.base.category].color;
    return `<button class="pod p${n}" style="--cat:${col}" ${isR ? 'data-open-r' : 'data-open-b'}="${it.id}">
      <div class="pod-img">${it.photo ? `<img src="${it.photo}" alt="">` : esc(name[0] || '?')}</div>
      <div class="pod-name">${esc(name)}</div><div class="pod-step">${fmtNote(it.mine.rating)}</div></button>`;
  };
  return pod(top[1], 2) + pod(top[0], 1) + pod(top[2], 3);
}
function recipeResults() {
  const q = norm(S.q);
  let list = recipes().filter(r => {
    const d = eff(r);
    if (S.rcat !== 'all' && d.category !== S.rcat) return false;
    if (S.favOnly && !r.favorite) return false;
    if (!q) return true;
    return norm(d.title + ' ' + d.ingredients.map(i => i.name).join(' ') + ' ' + (d.tags || []).join(' ')).includes(q);
  }).sort((a, b) => (b.mine?.rating ?? -1) - (a.mine?.rating ?? -1) || (b.favorite - a.favorite) || eff(a).title.localeCompare(eff(b).title, 'fr'));
  const top = q ? [] : list.filter(r => r.mine?.rating != null).slice(0, 3);
  return `${top.length ? `<div class="podium">${podium(top, 'r')}</div>` : ''}
    ${list.length ? `<div class="section-label">${list.length} recette${list.length > 1 ? 's' : ''}</div>` : ''}${list.length ? `<div class="grid">${list.map((r, i) => recipeCard(r, i)).join('')}</div>` :
      `<div class="empty"><b>${recipes().length ? 'Aucun résultat' : 'Aucune recette pour l’instant'}</b>${recipes().length ? 'Essayez un autre mot.' : 'Touchez + pour importer votre première recette.'}</div>`}`;
}
function renderRecipes() {
  const chips = [['all', 'Toutes'], ...Object.entries(RECIPE_CATS).map(([k, v]) => [k, v.label])];
  return `<header class="topbar"><div class="tb-row"><h1>Mes recettes</h1><button class="icon-btn" data-settings aria-label="Réglages">${ICONS.gear}</button></div>
    <input class="search" id="q" type="search" placeholder="Chercher un titre, un ingrédient…" value="${esc(S.q)}">
    <div class="chips"><button class="chip ${S.favOnly ? 'on' : ''}" data-fav>★ Favoris</button>${chips.map(([k, l]) => `<button class="chip ${S.rcat === k ? 'on' : ''}" data-rcat="${k}">${l}</button>`).join('')}</div></header>
    <div id="results">${recipeResults()}</div>`;
}

function bottleCard(b, i = 0) {
  const c = BAR_CATS[b.base.category] || BAR_CATS.autre, r = rarity(b.mine?.rating);
  return `<button class="card ${r ? 'r-' + r.k : ''}" style="--cat:${c.color};--i:${Math.min(i, 12)}" data-open-b="${b.id}">
    <span class="card-tag">${esc(c.label)}</span>${b.mine?.rating != null ? `<span class="card-score">${fmtNote(b.mine.rating)}</span>` : ''}
    <div class="card-inner"><div class="card-photo">${b.photo ? `<img src="${b.photo}" alt="" loading="lazy">` : esc(b.base.name[0] || '?')}</div>
    <div class="card-body"><div class="card-title">${esc(b.base.name)}</div>
    <div class="card-meta">${b.base.brand ? `<span>${esc(b.base.brand)}</span>` : ''}</div>
    ${r ? `<div class="rarity" style="--r:${r.color}">${r.label}</div>` : `<div class="card-meta">Pas encore noté</div>`}</div></div></button>`;
}
function barResults() {
  const q = norm(S.q);
  const inCat = bottles().filter(b => S.bcat === 'all' || b.base.category === S.bcat);
  const list = inCat.filter(b => !q || norm(b.base.name + ' ' + b.base.brand + ' ' + b.base.country + ' ' + Object.values(b.base.extra || {}).join(' ')).includes(q))
    .sort((a, b) => (b.mine?.rating ?? -1) - (a.mine?.rating ?? -1) || a.base.name.localeCompare(b.base.name, 'fr'));
  const top = inCat.filter(b => b.mine?.rating != null).sort((a, b) => b.mine.rating - a.mine.rating).slice(0, 3);
  return `${top.length && !q ? `<div class="podium">${podium(top, 'b')}</div>` : ''}
    ${list.length ? `<div class="section-label">${list.length} bouteille${list.length > 1 ? 's' : ''}</div><div class="grid">${list.map((b, i) => bottleCard(b, i)).join('')}</div>` :
      `<div class="empty"><b>${bottles().length ? 'Aucun résultat' : 'Votre bar est vide'}</b>${bottles().length ? '' : 'Touchez + pour ajouter une bouteille.'}</div>`}`;
}
function renderBar() {
  const chips = [['all', 'Tout'], ...Object.entries(BAR_CATS).map(([k, v]) => [k, v.label])];
  return `<header class="topbar"><div class="tb-row"><h1>Mon bar</h1><button class="icon-btn" data-settings aria-label="Réglages">${ICONS.gear}</button></div>
    <input class="search" id="q" type="search" placeholder="Chercher une bouteille, une distillerie…" value="${esc(S.q)}">
    <div class="chips">${chips.map(([k, l]) => `<button class="chip ${S.bcat === k ? 'on' : ''}" data-bcat="${k}">${l}</button>`).join('')}</div></header>
    <div id="results">${barResults()}</div>`;
}

function renderSettings() {
  const lb = Prefs.get('lastBackup'), days = lb ? Math.floor((Date.now() - lb) / 864e5) : null;
  const seg = (k, opts) => `<div class="seg" data-seg="${k}">${opts.map(([v, l]) => `<button data-v="${v}" class="${Prefs.get(k) === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  return `<div class="set">
    ${Sync.on ? `<div class="box"><h3>Base commune (NAS)</h3>
      <div>${Sync.ok ? '🟢 Connecté' : '🟠 Hors connexion : vos modifications partiront au retour du réseau'}${Sync.dirty.size ? ` · ${Sync.dirty.size} en attente` : ''}</div>
      <div>Je suis <b>${esc(me())}</b></div><button class="big-btn sec" id="p-who">Changer d’utilisateur</button></div>`
    : `<div class="box"><h3>Moi</h3>
      <div class="field"><label>Mon prénom</label><input id="p-name" value="${esc(Prefs.get('name'))}" placeholder="Affiché sur les cartes que j’envoie"></div></div>`}
    <div class="box"><h3>Affichage</h3>
      <div class="field"><label>Effets visuels (verre, fond animé)</label>${`<div class="seg" data-fxseg><button data-v="1" class="${Prefs.get('fx') !== false ? 'on' : ''}">Activés</button><button data-v="0" class="${Prefs.get('fx') === false ? 'on' : ''}">Désactivés</button></div>`}<div class="hint">Désactivez-les si le téléphone rame.</div></div>
      <div class="field"><label>Taille du texte</label>${seg('fs', [['n', 'Normal'], ['l', 'Grand'], ['xl', 'Très grand']])}</div>
      <div class="field"><label>Thème</label>${seg('theme', [['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']])}</div></div>
    <div class="box"><h3>Sauvegarde</h3>
      ${Sync.on ? '<div class="hint" style="color:var(--muted);font-size:.85rem">Les données sont sur le NAS (sauvegardées avec lui). L’export reste une copie de secours. Pour migrer une ancienne appli : exportez-la, puis « Importer une sauvegarde » ici.</div>' : ''}
      ${Sync.on ? '' : days == null ? '<div class="warn">Aucune sauvegarde pour l’instant.</div>' : days > 30 ? `<div class="warn">Dernière sauvegarde il y a ${days} jours.</div>` : `<div>Dernière sauvegarde : il y a ${days} jour${days > 1 ? 's' : ''}.</div>`}
      <button class="big-btn" id="export">${ICONS.file} Exporter toutes mes données</button>
      <button class="big-btn sec" id="import-file">Importer une sauvegarde ou une carte</button>
      <div class="hint" style="font-size:.85rem;color:var(--muted)">${recipes().length} recettes · ${bottles().length} bouteilles. Le fichier contient aussi les photos. Rangez-le sur le NAS (appli Synology Drive) ou dans vos mails.</div></div>
    ${Sync.on ? `<div class="box"><h3>Import intelligent (Claude)</h3>
      <div>${Sync.claude ? `✅ Clé active sur le NAS <span style="color:var(--muted)">${esc(Prefs.get('server')?.keyHint || '')}</span>` : '⚠️ Aucune clé : les imports par lien, photo ou PDF sont désactivés.'}</div>
      <div class="field"><label>${Sync.claude ? 'Remplacer la clé (expirée, nouvelle…)' : 'Coller la clé Claude'}</label><input id="p-nkey" type="password" placeholder="sk-ant-…" autocomplete="off">
        <div class="hint">Elle est vérifiée puis enregistrée sur le NAS uniquement, pour vous deux. Créez-la sur console.anthropic.com.</div></div>
      <button class="big-btn sec" id="p-savekey">Enregistrer la clé</button></div>` : `<div class="box"><h3>Import intelligent (Claude)</h3>
      <div class="field"><label>Clé API Anthropic</label><input id="p-key" type="password" value="${esc(Prefs.get('apiKey'))}" placeholder="sk-ant-…" autocomplete="off"><div class="hint">Reste uniquement dans ce téléphone. Plafond conseillé : 5 € dans la console Anthropic.</div></div>
      <div class="field"><label>Modèle</label><input id="p-model" value="${esc(Prefs.get('model'))}"><div class="hint">Par défaut : claude-haiku-5-5 (le moins cher). Si l’import par lien échoue, essayez claude-sonnet-5-5.</div></div></div>`}
    ${S.items.some(i => i.demo) ? `<div class="box"><h3>Exemples</h3><button class="big-btn danger" id="del-demo">Supprimer les cartes d’exemple</button></div>` : ''}
    <p style="text-align:center;color:var(--muted);font-size:.8rem">Titi-Sti · v${APP_VERSION} · ${Sync.on ? 'base commune sur le NAS' : 'données 100 % locales'}</p></div>`;
}

function bindMain() {
  const q = $('#q');
  if (q) q.oninput = () => { S.q = q.value; $('#results').innerHTML = S.tab === 'bar' ? barResults() : recipeResults(); bindOpen(); };
  document.querySelectorAll('[data-rcat]').forEach(b => b.onclick = () => { S.rcat = b.dataset.rcat; render(); });
  document.querySelectorAll('[data-bcat]').forEach(b => b.onclick = () => { S.bcat = b.dataset.bcat; render(); });
  const fav = $('[data-fav]'); if (fav) fav.onclick = () => { S.favOnly = !S.favOnly; render(); };
  bindOpen();
  document.querySelectorAll('#main [data-settings]').forEach(b => b.onclick = openSettings);
  if (S.tab === 'courses') bindCourses();
}
function openSettings(replace) {
  const el = screen('Réglages', renderSettings());
  replace === true ? replaceTop(el) : pushScreen(el);
  bindSettings(el);
}
function bindOpen() {
  document.querySelectorAll('#main [data-open-r]').forEach(b => b.onclick = () => openRecipe(b.dataset.openR));
  document.querySelectorAll('#main [data-open-b]').forEach(b => b.onclick = () => openBottle(b.dataset.openB));
}
function bindSettings(el) {
  const q = (x) => el.querySelector(x);
  const on = (sel, ev, f) => { const x = q(sel); if (x) x[ev] = f; };
  on('#p-name', 'onchange', e => Prefs.set('name', e.target.value.trim()));
  on('#p-key', 'onchange', e => { Prefs.set('apiKey', e.target.value.trim()); toast('Clé enregistrée'); });
  on('#p-model', 'onchange', e => Prefs.set('model', e.target.value.trim() || 'claude-haiku-5-5'));
  on('#p-who', 'onclick', () => { closeAll(); askUser(); });
  on('#p-savekey', 'onclick', async () => {
    const k = q('#p-nkey').value.trim(); if (!k) return toast('Collez d’abord la clé');
    const r = await withLoading('Vérification de la clé…', async () => {
      const res = await fetch('api/claude-key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: k }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || ('Erreur ' + res.status));
      return j;
    }, null, 'Clé non enregistrée');
    if (r) { Sync.claude = true; Prefs.set('server', { ...(Prefs.get('server') || {}), claude: true, keyHint: r.keyHint }); toast('✅ Clé enregistrée sur le NAS'); openSettings(true); }
  });
  el.querySelectorAll('[data-seg]').forEach(seg => seg.querySelectorAll('button').forEach(b => b.onclick = () => { Prefs.set(seg.dataset.seg, b.dataset.v); applyLook(); render(); openSettings(true); }));
  el.querySelectorAll('[data-fxseg] button').forEach(b => b.onclick = () => { Prefs.set('fx', b.dataset.v === '1'); applyLook(); openSettings(true); });
  q('#export').onclick = exportAll;
  q('#import-file').onclick = importFile;
  if (q('#del-demo')) q('#del-demo').onclick = async () => {
    const demo = S.items.filter(i => i.demo); if (!demo.length) return toast('Aucun exemple restant');
    if (!await confirmSheet(`Supprimer ${demo.length} carte(s) d’exemple ?`, 'Supprimer')) return;
    for (const d of demo) await remove(d.id); toast('Exemples supprimés'); render();
  };
}
function applyLook() {
  document.documentElement.dataset.fs = Prefs.get('fs');
  const t = Prefs.get('theme'), dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.classList.toggle('fx', Prefs.get('fx') !== false);
}

/* =====================================================================
   Fiche recette (style carnet)
   ===================================================================== */
function openRecipe(id, replace) {
  const r = byId(id); if (!r) return;
  const d = eff(r), c = RECIPE_CATS[d.category] || RECIPE_CATS.autre;
  let servings = d.servings || null;
  const el = screen(d.title, '', `<button class="icon-btn ${r.favorite ? 'on' : ''}" data-favb aria-label="Favori">${r.favorite ? ICONS.star : ICONS.starO}</button><button class="icon-btn" data-share aria-label="Partager">${ICONS.share}</button><button class="icon-btn" data-edit aria-label="Modifier">${ICONS.edit}</button>`);
  el.style.setProperty('--cat', c.color); el.classList.add('has-hero');
  if (r.photo) el.style.setProperty('--hero', `url("${r.photo}")`);
  const body = document.createElement('div'); body.className = 'paper'; el.appendChild(body);
  const draw = () => {
    const k = servings && d.servings ? servings / d.servings : 1;
    body.innerHTML = `${r.photo ? `<img class="hero" src="${r.photo}" alt="">` : `<div class="hero-ph">${esc(d.title[0] || '?')}</div>`}
    <div class="nb"><h1>${esc(d.title)}</h1>
      ${r.origin?.author ? `<div class="origin">Inspirée de « ${esc(r.origin.title || d.title)} » de ${esc(r.origin.author)}</div>` : ''}
      ${r.current ? `<div class="mod-banner"><span class="badge-mod">Modifiée</span> Vous avez modifié cette recette. <button data-orig>Voir l’original</button></div>` : ''}
      <div class="facts"><span class="fact">${esc(c.label)}</span>${d.prepMin ? `<span class="fact">Prépa ${d.prepMin} min</span>` : ''}${d.cookMin ? `<span class="fact">Cuisson ${d.cookMin} min</span>` : ''}<span class="fact">${esc(d.difficulty)}</span>${(() => { const lp = lastPlanned(d.title, r.id); return lp ? `<span class="fact">🗓 Au menu ${agoText(lp.days)}</span>` : ''; })()}</div>
      ${scoreBox(r)}
      <div class="btn-row" style="margin:14px 0 0"><button class="big-btn" data-cook style="background:var(--cat);color:#fff">${ICONS.chef} Cuisiner</button><button class="big-btn sec" data-cart>🛒 Aux courses</button></div>
      <h3>Ingrédients</h3>
      ${d.servings ? `<div class="serv"><button data-s="-1" aria-label="Moins">−</button><b>${servings} portion${servings > 1 ? 's' : ''}</b><button data-s="1" aria-label="Plus">+</button></div>` : ''}
      <ul class="ing">${d.ingredients.map(i => `<li><span class="q">${esc([fmtQty(i.qty == null ? null : i.qty * k), i.unit].filter(Boolean).join(' '))}</span><span>${esc(i.name)}</span></li>`).join('')}</ul>
      <h3>Préparation</h3><ol class="steps">${d.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      ${d.notes ? `<h3>Notes</h3><div class="notes">${esc(d.notes)}</div>` : ''}
      ${r.mine?.comment ? `<h3>Mon avis</h3><div class="notes">${esc(r.mine.comment)}</div>` : ''}
      ${r.others?.length ? `<h3>Avis reçus</h3>${r.others.map(o => `<div class="avis" style="border-color:var(--paper-line)"><b>${esc(o.author)}</b>${fmtNote(o.rating)}/10${o.comment ? `<div class="notes" style="opacity:.75">${esc(o.comment)}</div>` : ''}</div>`).join('')}` : ''}
      ${d.tags?.length ? `<p style="font-family:system-ui;opacity:.7">${d.tags.map(t => '#' + esc(t)).join(' ')}</p>` : ''}
      ${r.sourceUrl ? `<p style="font-family:system-ui;font-size:.85rem;opacity:.7">Source : <a class="link" href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">${esc(r.sourceUrl)}</a></p>` : ''}
      <button class="big-btn danger" data-del style="margin-top:24px">${ICONS.trash} <span>Maintenir pour supprimer</span></button>
    </div>`;
    body.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { servings = Math.max(1, servings + +b.dataset.s); draw(); });
    body.querySelector('[data-rate]').onclick = () => rateItem(r);
    body.querySelector('[data-cart]').onclick = () => addIngredientsSheet(r, servings && d.servings ? servings / d.servings : 1);
    body.querySelector('[data-cook]').onclick = () => cookMode(d, servings && d.servings ? servings / d.servings : 1, c.color);
    const o = body.querySelector('[data-orig]'); if (o) o.onclick = () => showOriginal(r);
    holdDelete(body.querySelector('[data-del]'), async () => { await remove(r.id); closeTop(); render(); toast('Recette supprimée'); });
  };
  draw();
  el.querySelector('[data-favb]').onclick = async (e) => {
    const btn = e.currentTarget; r.favorite = !r.favorite; await save(r);
    btn.classList.toggle('on', r.favorite); btn.innerHTML = r.favorite ? ICONS.star : ICONS.starO; bump(btn, 'pop');
    if (r.favorite) sparkle(btn, 9, ['#f6d365', '#e0a800', '#fff1b8']);
    render();
  };
  el.querySelector('[data-edit]').onclick = () => editRecipe(r);
  el.querySelector('[data-share]').onclick = () => shareCard(r);
  replace ? replaceTop(el) : pushScreen(el);
}
function scoreBox(r) {
  const rr = rarity(r.mine?.rating), avg = householdAvg(r);
  return `<div class="box" style="display:flex;align-items:center;gap:16px;font-family:system-ui,sans-serif;background:color-mix(in srgb,var(--paper-text) 6%,transparent)">
    <div class="score-big">${fmtNote(r.mine?.rating)}<small>/10</small></div>
    <div style="flex:1">${rr ? `<div class="rarity" style="--r:${rr.color};font-size:.9rem">${rr.label}</div>` : '<div style="opacity:.7">Pas encore notée</div>'}
    ${avg != null && r.others?.length ? `<div style="opacity:.75;font-size:.9rem">Moyenne du foyer : <b>${fmtNote(avg)}</b></div>` : ''}</div>
    <button class="big-btn" data-rate style="width:auto;padding:12px 16px">Noter</button></div>`;
}
function showOriginal(r) {
  const d = r.base;
  const el = sheet(`<h2>Version originale</h2>
    <div class="paper" style="border-radius:14px;padding:4px 14px 14px"><div class="nb" style="padding:10px 0"><h1 style="font-size:1.3rem">${esc(d.title)}</h1>
    <h3>Ingrédients</h3><ul class="ing">${d.ingredients.map(i => `<li>${esc(ingLine(i))}</li>`).join('')}</ul>
    <h3>Préparation</h3><ol class="steps">${d.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div></div>
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:14px"><button class="big-btn danger" data-restore>Restaurer l’original (efface mes modifications)</button><button class="big-btn sec" data-close>Fermer</button></div>`);
  el.querySelector('[data-close]').onclick = () => closeTop();
  el.querySelector('[data-restore]').onclick = async () => {
    closeTop();
    if (!await confirmSheet('Effacer vos modifications ?', 'Restaurer')) return;
    r.current = null; await save(r); render(); openRecipe(r.id, true); toast('Original restauré');
  };
}

/* ---------- mode cuisine ---------- */
async function cookMode(d, k, color) {
  let i = -1, lock = null; // -1 = ingrédients
  try { lock = await navigator.wakeLock?.request('screen'); } catch { }
  const el = document.createElement('div'); el.className = 'cook'; el.style.setProperty('--cat', color);
  const n = d.steps.length;
  const draw = () => {
    el.innerHTML = `<div class="cook-top"><div class="prog"><i style="width:${(i + 1) / (n) * 100}%"></i></div><button data-x>Fermer</button></div>
      <div class="cook-body">${i < 0 ? `<div class="cook-n">Ingrédients</div><div class="cook-ing">${d.ingredients.map(x => '• ' + esc(ingLine(x, k))).join('<br>')}</div>`
        : `<div class="cook-n">Étape ${i + 1} / ${n}</div><div class="cook-step">${esc(d.steps[i])}</div>`}</div>
      <div class="cook-nav"><button data-p ${i < 0 ? 'disabled style="opacity:.3"' : ''}>‹ Retour</button><button class="next" data-n>${i >= n - 1 ? 'Terminé ✓' : i < 0 ? 'Commencer ›' : 'Suivant ›'}</button></div>`;
    el.querySelector('[data-x]').onclick = () => closeTop();
    el.querySelector('[data-p]').onclick = () => { if (i > -1) { i--; draw(); } };
    el.querySelector('[data-n]').onclick = () => { if (i >= n - 1) closeTop(); else { i++; draw(); } };
  };
  draw();
  pushScreen(el, () => { try { lock?.release(); } catch { } });
}

/* ---------- édition recette ---------- */
function editRecipe(r, draftNote) {
  const isNew = !r.id || !byId(r.id);
  const d = clone(eff(r));
  let photo = r.photo || null;
  const el = screen(isNew ? 'Nouvelle recette' : 'Modifier', `<div class="form">
    ${draftNote ? `<div class="draft-note">${draftNote}</div>` : ''}
    ${!isNew && !r.current ? `<div class="draft-note">L’original sera conservé : vous pourrez toujours y revenir.</div>` : ''}
    <div class="field"><label>Photo</label><div class="photo-pick"><div class="ph" id="ph">${photo ? `<img src="${photo}">` : 'Aucune'}</div>
      <div style="display:flex;flex-direction:column;gap:8px;flex:1"><div style="display:flex;gap:8px"><button class="big-btn sec" data-cam style="padding:11px">${ICONS.camera} Photo</button><button class="big-btn sec" data-pick style="padding:11px">Galerie</button></div>${photo ? '<button class="big-btn danger" data-nophoto style="padding:9px">Retirer</button>' : ''}</div></div></div>
    <div class="field"><label>Titre</label><input id="f-title" value="${esc(d.title)}"></div>
    <div class="row2"><div class="field"><label>Catégorie</label><select id="f-cat">${Object.entries(RECIPE_CATS).map(([k, v]) => `<option value="${k}" ${d.category === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
      <div class="field"><label>Difficulté</label><select id="f-diff">${DIFFS.map(x => `<option ${d.difficulty === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
    <div class="row3"><div class="field"><label>Portions</label><input id="f-serv" type="number" inputmode="numeric" min="1" value="${d.servings ?? ''}"></div>
      <div class="field"><label>Prépa (min)</label><input id="f-prep" type="number" inputmode="numeric" value="${d.prepMin ?? ''}"></div>
      <div class="field"><label>Cuisson (min)</label><input id="f-cook" type="number" inputmode="numeric" value="${d.cookMin ?? ''}"></div></div>
    <div class="field"><label>Ingrédients</label><textarea id="f-ing" rows="8">${esc(d.ingredients.map(i => ingLine(i)).join('\n'))}</textarea><div class="hint">Un par ligne, ex. « 200 g farine », « 3 œufs ».</div></div>
    <div class="field"><label>Étapes</label><textarea id="f-steps" rows="10">${esc(d.steps.join('\n\n'))}</textarea><div class="hint">Séparez les étapes par une ligne vide.</div></div>
    <div class="field"><label>Notes</label><textarea id="f-notes" rows="3">${esc(d.notes || '')}</textarea></div>
    <div class="field"><label>Étiquettes</label><input id="f-tags" value="${esc((d.tags || []).join(', '))}" placeholder="rapide, été, apéro"></div>
    <div class="field"><label>Lien d’origine</label><input id="f-src" value="${esc(r.sourceUrl || '')}" placeholder="https://…"></div>
    <button class="big-btn" data-save>Enregistrer</button></div>`);
  const setPhoto = (p) => { photo = p; el.querySelector('#ph').innerHTML = p ? `<img src="${p}">` : 'Aucune'; };
  el.querySelector('[data-pick]').onclick = async () => { const p = await pickImage(false); if (p) setPhoto(p); };
  el.querySelector('[data-cam]').onclick = async () => { const p = await pickImage(true); if (p) setPhoto(p); };
  const np = el.querySelector('[data-nophoto]'); if (np) np.onclick = () => { setPhoto(null); np.remove(); };
  el.querySelector('[data-save]').onclick = async () => {
    const v = (id) => el.querySelector(id).value;
    const nd = {
      title: v('#f-title').trim() || 'Recette sans titre', category: v('#f-cat'), difficulty: v('#f-diff'),
      servings: +v('#f-serv') || null, prepMin: +v('#f-prep') || null, cookMin: +v('#f-cook') || null,
      ingredients: v('#f-ing').split('\n').map(parseIng).filter(Boolean),
      steps: v('#f-steps').split(/\n\s*\n/).map(s => s.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean),
      notes: v('#f-notes').trim(), tags: v('#f-tags').split(',').map(s => s.trim()).filter(Boolean),
    };
    // Une seule étape longue sans lignes vides ? on découpe par ligne.
    if (nd.steps.length === 1 && v('#f-steps').includes('\n')) nd.steps = v('#f-steps').split('\n').map(s => s.trim()).filter(Boolean);
    const item = isNew ? { id: r.id || uid(), kind: 'recipe', createdAt: Date.now(), base: nd, current: null, favorite: false, origin: r.origin || null, mine: { rating: null, comment: '', tastedAt: '' }, others: [] } : r;
    if (!isNew) {
      if (JSON.stringify(nd) !== JSON.stringify(r.base)) item.current = nd; else item.current = null;
    }
    item.photo = photo; item.sourceUrl = v('#f-src').trim();
    await save(item); closeTop(); render();
    if (isNew) { closeAll(); openRecipe(item.id); } else openRecipe(item.id, true);
    toast('Enregistré');
  };
  pushScreen(el);
}

/* =====================================================================
   Fiche bouteille
   ===================================================================== */
function openBottle(id, replace) {
  const b = byId(id); if (!b) return;
  const d = b.base, c = BAR_CATS[d.category] || BAR_CATS.autre, r = rarity(b.mine?.rating), avg = householdAvg(b);
  const kv = [['Catégorie', c.label], ['Distillerie / marque', d.brand], ['Pays', d.country], ['Degré', d.abv != null && d.abv !== '' ? String(d.abv).replace('.', ',') + ' %' : ''], ['Prix', d.price ? d.price + ' €' : ''],
    ...c.extra.map(([k, l]) => [l, d.extra?.[k]])].filter(([, v]) => v);
  const el = screen(d.name, `
    ${b.photo ? `<img class="hero" src="${b.photo}" alt="">` : `<div class="hero-ph" style="--cat:${c.color}">${esc(d.name[0] || '?')}</div>`}
    <div class="bt"><h1>${esc(d.name)}</h1><div class="sub">${esc([d.brand, d.country].filter(Boolean).join(' · '))}</div>
      <div class="box" style="display:flex;align-items:center;gap:16px">
        <div class="score-big">${fmtNote(b.mine?.rating)}<small>/10</small></div>
        <div style="flex:1">${r ? `<div class="rarity" style="--r:${r.color};font-size:.9rem">${r.label}</div>` : '<div style="color:var(--muted)">Pas encore noté</div>'}
        ${avg != null && b.others?.length ? `<div style="color:var(--muted);font-size:.9rem">Moyenne du foyer : <b style="color:var(--text)">${fmtNote(avg)}</b></div>` : ''}</div>
        <button class="big-btn" data-rate style="width:auto;padding:12px 16px">Noter</button></div>
      ${b.mine?.comment ? `<div class="box"><h3>Mon avis</h3><div class="notes">${esc(b.mine.comment)}</div>${b.mine.tastedAt ? `<div style="color:var(--muted);font-size:.85rem;margin-top:6px">Goûté le ${esc(b.mine.tastedAt)}</div>` : ''}</div>` : ''}
      ${b.others?.length ? `<div class="box"><h3>Avis reçus</h3>${b.others.map(o => `<div class="avis"><b>${esc(o.author)}</b>${fmtNote(o.rating)}/10${o.comment ? `<div class="notes" style="color:var(--muted)">${esc(o.comment)}</div>` : ''}</div>`).join('')}</div>` : ''}
      ${d.description ? `<div class="box"><h3>Description</h3><div class="notes">${esc(d.description)}</div></div>` : ''}
      ${kv.length ? `<dl class="kv">${kv.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
      <button class="big-btn danger" data-del style="margin-top:10px">${ICONS.trash} <span>Maintenir pour supprimer</span></button></div>`,
    `<button class="icon-btn" data-share aria-label="Partager">${ICONS.share}</button><button class="icon-btn" data-edit aria-label="Modifier">${ICONS.edit}</button>`);
  el.style.setProperty('--cat', c.color); el.classList.add('has-hero');
  if (b.photo) el.style.setProperty('--hero', `url("${b.photo}")`);
  el.querySelector('[data-rate]').onclick = () => rateItem(b);
  el.querySelector('[data-edit]').onclick = () => editBottle(b);
  el.querySelector('[data-share]').onclick = () => shareCard(b);
  holdDelete(el.querySelector('[data-del]'), async () => { await remove(b.id); closeTop(); render(); toast('Bouteille supprimée'); });
  replace ? replaceTop(el) : pushScreen(el);
}
function rateItem(b) {
  const reopen = () => b.kind === 'recipe' ? openRecipe(b.id, true) : openBottle(b.id, true);
  const m = b.mine || { rating: null, comment: '', tastedAt: '' };
  let val = m.rating ?? 7;
  const el = sheet(`<h2>Ma note</h2>
    <div class="rating-in"><input type="range" min="0" max="10" step="0.5" value="${val}" id="rg"><output id="ro">${fmtNote(val)}</output></div>
    <div id="rr" style="text-align:center;margin:6px 0 12px"></div>
    <div class="field"><label>Mon commentaire (reste privé sauf si je le partage)</label><textarea id="rc" rows="4">${esc(m.comment)}</textarea></div>
    <div class="field" style="margin-top:10px"><label>${b.kind === 'recipe' ? 'Date' : 'Date de dégustation'}</label><input id="rd" type="date" value="${esc(m.tastedAt || today())}"></div>
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:14px"><button class="big-btn" data-ok>Enregistrer</button>${m.rating != null ? '<button class="big-btn sec" data-clear>Retirer ma note</button>' : ''}</div>`);
  const upd = () => { $('#ro').textContent = fmtNote(val); const r = rarity(val); $('#rr').innerHTML = `<span class="rarity" style="--r:${r.color};font-size:1rem">${r.label}</span>`; };
  upd(); $('#rg').oninput = e => { val = +e.target.value; upd(); bump($('#ro')); };
  el.querySelector('[data-ok]').onclick = async () => {
    b.mine = { rating: val, comment: $('#rc').value.trim(), tastedAt: $('#rd').value }; await save(b); closeTop(); render(); reopen();
    const rr = rarity(val), sc = document.querySelector('.screen:last-of-type .score-big');
    bump(sc, 'pop');
    if (rr && ['rare', 'epique', 'legendaire'].includes(rr.k)) setTimeout(() => sparkle(sc, rr.k === 'legendaire' ? 22 : rr.k === 'epique' ? 14 : 8, rr.k === 'legendaire' ? ['#f6d365', '#d4a017', '#fff1b8'] : [rr.color, '#f6d365', '#fff']), 120);
  };
  const cl = el.querySelector('[data-clear]'); if (cl) cl.onclick = async () => { b.mine = { ...m, rating: null }; await save(b); closeTop(); render(); reopen(); };
}
function editBottle(b, draftNote) {
  const isNew = !b.id || !byId(b.id);
  const d = clone(b.base || { name: '', category: 'gin', brand: '', country: '', abv: null, description: '', price: null, extra: {} });
  let photo = b.photo || null;
  const el = screen(isNew ? 'Nouvelle bouteille' : 'Modifier', `<div class="form">
    ${draftNote ? `<div class="draft-note">${draftNote}</div>` : ''}
    <div class="field"><label>Photo</label><div class="photo-pick"><div class="ph" id="ph">${photo ? `<img src="${photo}">` : 'Aucune'}</div>
      <div style="display:flex;flex-direction:column;gap:8px;flex:1"><div style="display:flex;gap:8px"><button class="big-btn sec" data-cam style="padding:11px">${ICONS.camera} Photo</button><button class="big-btn sec" data-pick style="padding:11px">Galerie</button></div>
      <button class="big-btn sec" data-ai style="padding:11px">✨ Remplir depuis l’étiquette</button></div></div><div class="hint">La photo de la carte est indépendante des photos d’étiquette analysées par Claude.</div></div>
    <div class="field"><label>Nom</label><input id="b-name" value="${esc(d.name)}"></div>
    <div class="row2"><div class="field"><label>Catégorie</label><select id="b-cat">${Object.entries(BAR_CATS).map(([k, v]) => `<option value="${k}" ${d.category === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
      <div class="field"><label>Degré (%)</label><input id="b-abv" type="number" step="0.1" inputmode="decimal" value="${d.abv ?? ''}"></div></div>
    <div class="row2"><div class="field"><label>Distillerie / marque</label><input id="b-brand" value="${esc(d.brand)}"></div>
      <div class="field"><label>Pays</label><input id="b-country" value="${esc(d.country)}"></div></div>
    <div id="b-extra"></div>
    <div class="field"><label>Prix (€)</label><input id="b-price" type="number" step="0.5" inputmode="decimal" value="${d.price ?? ''}"></div>
    <div class="field"><label>Description</label><textarea id="b-desc" rows="4">${esc(d.description)}</textarea></div>
    <button class="big-btn" data-save>Enregistrer</button></div>`);
  const drawExtra = () => {
    const cat = el.querySelector('#b-cat').value;
    el.querySelector('#b-extra').innerHTML = BAR_CATS[cat].extra.map(([k, l]) => `<div class="field" style="margin-bottom:14px"><label>${esc(l)}</label><input data-x="${k}" value="${esc(d.extra?.[k] || '')}"></div>`).join('');
    el.querySelectorAll('[data-x]').forEach(i => i.oninput = () => { d.extra = d.extra || {}; d.extra[i.dataset.x] = i.value; });
  };
  drawExtra(); el.querySelector('#b-cat').onchange = drawExtra;
  const setPhoto = (p) => { photo = p; el.querySelector('#ph').innerHTML = p ? `<img src="${p}">` : 'Aucune'; };
  el.querySelector('[data-pick]').onclick = async () => { const p = await pickImage(false); if (p) setPhoto(p); };
  el.querySelector('[data-cam]').onclick = async () => { const p = await pickImage(true); if (p) setPhoto(p); };
  el.querySelector('[data-ai]').onclick = async () => {
    const shots = await scanLabels(); if (!shots) return;
    if (!photo) setPhoto(shots[0]);
    const j = await withLoading('Lecture de l’étiquette…', () => askBottle(shots));
    if (!j) return;
    const nb = cleanBottle(j);
    const set = (id, v) => { if (v != null && v !== '') el.querySelector(id).value = v; };
    set('#b-name', nb.name); el.querySelector('#b-cat').value = nb.category; set('#b-abv', nb.abv); set('#b-brand', nb.brand); set('#b-country', nb.country); set('#b-desc', nb.description);
    d.extra = { ...(d.extra || {}), ...nb.extra }; drawExtra(); toast('Vérifiez les champs avant d’enregistrer');
  };
  el.querySelector('[data-save]').onclick = async () => {
    const v = (id) => el.querySelector(id).value;
    const cat = v('#b-cat'), extra = {}; for (const [k] of BAR_CATS[cat].extra) extra[k] = (d.extra?.[k] || '').trim();
    const nd = { name: v('#b-name').trim() || 'Sans nom', category: cat, brand: v('#b-brand').trim(), country: v('#b-country').trim(), abv: v('#b-abv') === '' ? null : +v('#b-abv'), price: v('#b-price') === '' ? null : +v('#b-price'), description: v('#b-desc').trim(), extra };
    const item = isNew ? { id: uid(), kind: 'bottle', createdAt: Date.now(), mine: { rating: null, comment: '', tastedAt: '' }, others: [] } : b;
    item.base = nd; item.photo = photo;
    await save(item); closeTop(); render();
    if (isNew) { closeAll(); openBottle(item.id); if (item.mine.rating == null) rateItem(item); } else openBottle(item.id, true);
    toast('Enregistré');
  };
  pushScreen(el);
}

/* =====================================================================
   Partage : carte recto-verso + QR + lien + fichier
   ===================================================================== */
function cardFace(item) {
  if (item.kind === 'recipe') {
    const d = eff(item), c = RECIPE_CATS[d.category] || RECIPE_CATS.autre, t = (d.prepMin || 0) + (d.cookMin || 0), r = rarity(item.mine?.rating);
    return { color: c.color, rk: r ? 'r-' + r.k : '', photo: item.photo, letter: d.title[0], title: d.title, meta: [c.label, t ? t + ' min' : '', item.mine?.rating != null ? fmtNote(item.mine.rating) + '/10' : '', r?.label].filter(Boolean) };
  }
  const d = item.base, c = BAR_CATS[d.category] || BAR_CATS.autre, r = rarity(item.mine?.rating);
  return { color: c.color, rk: r ? 'r-' + r.k : '', photo: item.photo, letter: d.name[0], title: d.name, meta: [c.label, d.brand, item.mine?.rating != null ? fmtNote(item.mine.rating) + '/10' : '', r?.label].filter(Boolean) };
}
/* ---------- Carte-image : l'image de la carte contient la photo ET un QR code avec les données ----------
   On la partage comme une photo (WhatsApp, mail…). Le destinataire la partage vers Titi-Sti (ou la
   choisit dans sa galerie) : l'appli lit le QR code dans l'image et récupère la photo en la découpant. */
const CARD_W = 1200, CARD_H = 1600, PHOTO_BOX = { x: 60, y: 60, w: 1080, h: 560 };
const B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
function b45enc(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) { let x = bytes[i] * 256 + bytes[i + 1]; const a = x % 45; x = (x - a) / 45; const b = x % 45; out += B45[a] + B45[b] + B45[(x - b) / 45]; }
    else { const x = bytes[i]; out += B45[x % 45] + B45[Math.floor(x / 45)]; }
  }
  return out;
}
function b45dec(s) {
  const v = [...s].map(ch => { const i = B45.indexOf(ch); if (i < 0) throw new Error('b45'); return i; });
  const out = [];
  for (let i = 0; i < v.length; i += 3) {
    if (i + 2 < v.length) { const x = v[i] + v[i + 1] * 45 + v[i + 2] * 2025; out.push(x >> 8, x & 255); }
    else out.push(v[i] + v[i + 1] * 45);
  }
  return new Uint8Array(out);
}
async function deflateObj(o) { return pipe(new TextEncoder().encode(JSON.stringify(o)), new CompressionStream('deflate-raw')); }
async function inflateObj(b) { return JSON.parse(new TextDecoder().decode(await pipe(b, new DecompressionStream('deflate-raw')))); }
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function fitText(g, text, maxW, size, weight) {
  let s = size; g.font = `${weight} ${s}px system-ui, -apple-system, Roboto, sans-serif`;
  while (g.measureText(text).width > maxW && s > size * .6) { s -= 2; g.font = `${weight} ${s}px system-ui, -apple-system, Roboto, sans-serif`; }
  let t = text; while (g.measureText(t).width > maxW && t.length > 3) t = t.slice(0, -2);
  return t === text ? t : t.trim() + '…';
}
// Renvoie un Blob JPEG de la carte, ou null si les données ne tiennent pas dans un QR code.
async function cardImage(item, withAvis) {
  const f = cardFace(item);
  const g0 = document.createElement('canvas').getContext('2d');
  // Zone où la photo est dessinée (en entier, sans rognage) : transmise pour que le destinataire la découpe.
  let img = null, rect = null;
  if (item.photo) {
    img = await loadImg(item.photo);
    const k = Math.min(PHOTO_BOX.w / img.naturalWidth, PHOTO_BOX.h / img.naturalHeight);
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    rect = [PHOTO_BOX.x + Math.round((PHOTO_BOX.w - w) / 2), PHOTO_BOX.y + Math.round((PHOTO_BOX.h - h) / 2), w, h];
  }
  const p = cardPayload(item, withAvis); if (rect) p.hp = rect;
  const data = 'TS1:' + b45enc(await deflateObj(p));
  let qr; try { qr = qrcode(0, 'L'); qr.addData(data, 'Alphanumeric'); qr.make(); } catch { return null; }
  const c = document.createElement('canvas'); c.width = CARD_W; c.height = CARD_H; const g = c.getContext('2d');
  // Cadre (couleur de catégorie, ou or pour une carte légendaire)
  if (f.rk === 'r-legendaire') { const gr = g.createLinearGradient(0, 0, CARD_W, CARD_H); gr.addColorStop(0, '#f6d365'); gr.addColorStop(.5, '#d4a017'); gr.addColorStop(1, '#fff1b8'); g.fillStyle = gr; }
  else g.fillStyle = f.color;
  g.fillRect(0, 0, CARD_W, CARD_H);
  g.fillStyle = '#fffdf8'; rr(g, 30, 30, CARD_W - 60, CARD_H - 60, 36); g.fill();
  // Photo : fond flouté + photo entière par-dessus
  g.save(); rr(g, PHOTO_BOX.x, PHOTO_BOX.y, PHOTO_BOX.w, PHOTO_BOX.h, 24); g.clip();
  if (img) {
    const k = Math.max(PHOTO_BOX.w / img.naturalWidth, PHOTO_BOX.h / img.naturalHeight);
    g.filter = 'blur(28px) brightness(.85)';
    g.drawImage(img, PHOTO_BOX.x + (PHOTO_BOX.w - img.naturalWidth * k) / 2, PHOTO_BOX.y + (PHOTO_BOX.h - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    g.filter = 'none';
    g.drawImage(img, rect[0], rect[1], rect[2], rect[3]);
  } else {
    const gr = g.createLinearGradient(PHOTO_BOX.x, PHOTO_BOX.y, PHOTO_BOX.x + PHOTO_BOX.w, PHOTO_BOX.y + PHOTO_BOX.h);
    gr.addColorStop(0, f.color); gr.addColorStop(1, '#222'); g.fillStyle = gr; g.fillRect(PHOTO_BOX.x, PHOTO_BOX.y, PHOTO_BOX.w, PHOTO_BOX.h);
    g.fillStyle = '#fff'; g.font = '800 220px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText((f.letter || '?').toUpperCase(), CARD_W / 2, PHOTO_BOX.y + PHOTO_BOX.h / 2); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }
  g.restore();
  // Titre + infos
  g.fillStyle = '#1d1d1f'; const t = fitText(g, f.title, CARD_W - 140, 60, 750); g.fillText(t, 70, 700);
  g.fillStyle = '#6b6b70'; const m = fitText(g, f.meta.join('  ·  '), CARD_W - 140, 34, 500); g.fillText(m, 70, 752);
  // QR code
  const n = qr.getModuleCount(), quiet = 4, avail = 770, mod = Math.max(2, Math.floor(avail / (n + quiet * 2))), qs = mod * (n + quiet * 2);
  const qx = Math.round((CARD_W - qs) / 2), qy = 780 + Math.round((avail - qs) / 2);
  g.fillStyle = '#fff'; g.fillRect(qx, qy, qs, qs); g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (qr.isDark(r, col)) g.fillRect(qx + (col + quiet) * mod, qy + (r + quiet) * mod, mod, mod);
  g.fillStyle = '#8a8a90'; g.font = '500 26px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('Titi-Sti · partagez cette image vers Titi-Sti pour l’ajouter', CARD_W / 2, CARD_H - 52);
  return new Promise(res => c.toBlob(b => res(b), 'image/jpeg', .9));
}
// Lit une carte-image (reçue par WhatsApp, galerie…). Renvoie { p, photo } ou null si ce n'est pas une carte.
async function readCardImage(blob) {
  const bmp = await createImageBitmap(blob);
  let text = null;
  if ('BarcodeDetector' in window) {
    try { const hits = await new BarcodeDetector({ formats: ['qr_code'] }).detect(bmp); text = hits.map(h => h.rawValue).find(v => v && v.startsWith('TS1:')) || null; } catch { }
  }
  if (!text && typeof jsQR !== 'undefined') {
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d'); g.drawImage(bmp, 0, 0, c.width, c.height);
    const r = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
    if (r && r.data && r.data.startsWith('TS1:')) text = r.data;
  }
  if (!text) return null;
  const p = await inflateObj(b45dec(text.slice(4)));
  let photo = null;
  if (Array.isArray(p.hp) && p.hp.length === 4) {
    const k = bmp.width / CARD_W, [x, y, w, h] = p.hp.map(Number);
    if ([x, y, w, h].every(Number.isFinite) && w > 10 && h > 10) {
      const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
      c.getContext('2d').drawImage(bmp, x * k, y * k, w * k, h * k, 0, 0, c.width, c.height);
      photo = await compressImage(c.toDataURL('image/jpeg', .92));
    }
  }
  delete p.hp;
  return { p, photo };
}

// Scanner intégré : lit un QR code de carte avec la caméra (gère aussi les grandes recettes)
async function scanCard() {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); }
  catch { previewSheet({ title: 'Caméra indisponible', body: '<p>Autorisez l’accès à la caméra pour Titi-Sti dans les paramètres du téléphone, puis réessayez.</p>', actions: [['ok', 'OK', 'sec']] }); return; }
  let stop = false;
  const el = document.createElement('div'); el.className = 'cook';
  el.innerHTML = `<div class="cook-top"><b style="flex:1;font-size:1.1rem">Scanner une carte</b><button data-x>Fermer</button></div>
    <div style="flex:1;position:relative;overflow:hidden;background:#000"><video playsinline muted style="width:100%;height:100%;object-fit:cover"></video>
    <div style="position:absolute;inset:14% 7%;border:4px solid #fff;border-radius:24px;box-shadow:0 0 0 3000px rgba(0,0,0,.35)"></div></div>
    <div style="padding:16px 18px calc(18px + env(safe-area-inset-bottom));text-align:center;color:#ccc">Visez le QR code de la carte, sur l’écran de l’autre téléphone. Rapprochez-vous si le code est très dense.</div>`;
  pushScreen(el, () => { stop = true; stream.getTracks().forEach(t => t.stop()); });
  el.querySelector('[data-x]').onclick = () => closeTop();
  const video = el.querySelector('video'); video.srcObject = stream;
  try { await video.play(); } catch { }
  const det = ('BarcodeDetector' in window) ? new BarcodeDetector({ formats: ['qr_code'] }) : null;
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  const ok = (v) => v && (v.startsWith('TS1:') || v.includes('#c='));
  const tick = async () => {
    if (stop) return;
    let val = null;
    try {
      if (det) val = (await det.detect(video)).map(x => x.rawValue).find(ok) || null;
      if (!val && typeof jsQR !== 'undefined' && video.videoWidth) {
        // Centre de l'image en pleine résolution (là où l'utilisateur vise) : indispensable pour les QR très denses
        const vw = video.videoWidth, vh = video.videoHeight, side = Math.min(vw, vh, 1400);
        c.width = side; c.height = side; g.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, side, side);
        const r = jsQR(g.getImageData(0, 0, side, side).data, side, side, { inversionAttempts: 'dontInvert' });
        if (r && ok(r.data)) val = r.data;
      }
    } catch { }
    if (val) {
      closeTop(); try { navigator.vibrate?.(60); } catch { }
      try { const p = val.startsWith('TS1:') ? await inflateObj(b45dec(val.slice(4))) : await unpackPayload(val.split('#c=')[1]); return handleIncoming(p); }
      catch { return toast('QR code illisible, réessayez'); }
    }
    setTimeout(tick, 250);
  };
  tick();
}
// Menu « Carte reçue » : scanner, ou choisir l'image reçue (WhatsApp, mail…) / un fichier
function receiveMenu() {
  const el = sheet(`<h2>Ajouter une carte reçue</h2>
    <button class="menu-item" data-a="scan">${ICONS.camera}<span>Scanner un QR code<small>Affiché sur l’autre téléphone (même les grandes recettes)</small></span></button>
    <button class="menu-item" data-a="pick">${ICONS.file}<span>Choisir les fichiers reçus<small>Un ou plusieurs fichiers « … - Titi-Sti.txt » (dossier Téléchargements ou WhatsApp Documents)</small></span></button>
    <p style="color:var(--muted);font-size:.88rem;margin:6px 4px 0">Plus rapide : dans WhatsApp, appui long sur le fichier → Partager → Titi-Sti.</p>`);
  el.querySelector('[data-a=scan]').onclick = () => { closeTop(); scanCard(); };
  el.querySelector('[data-a=pick]').onclick = () => { closeTop(); importFile(); };
}
async function shareCard(item) {
  const f = cardFace(item);
  const el = sheet(`<h2>Partager la carte</h2>
    <div class="flip" id="flip" style="--cat:${f.color}"><div class="flip-in">
      <div class="face ${f.rk}"><div class="face-in"><div class="fp">${f.photo ? `<img src="${f.photo}">` : esc(f.letter || '?')}</div>
        <div class="ft"><h3>${esc(f.title)}</h3><div class="card-meta">${f.meta.map(esc).join(' · ')}</div></div></div></div>
      <div class="face backface ${f.rk}"><div class="face-in" id="qrzone"><div class="spinner"></div></div></div></div></div>
    <div class="flip-hint">Touchez la carte : QR code pour un échange en direct</div>
    ${item.mine?.rating != null ? `<label class="check"><input type="checkbox" id="withav" checked> Joindre mon avis (${fmtNote(item.mine.rating)}/10)</label>` : ''}
    <div style="display:flex;flex-direction:column;gap:10px">
      <button class="big-btn" data-img disabled style="opacity:.5">${ICONS.share} Partager (WhatsApp, mail…)</button>
      <div id="imgnote" style="font-size:.85rem;color:var(--muted);text-align:center">Préparation de la carte…</div></div>`);
  const flip = el.querySelector('#flip'); flip.onclick = () => flip.classList.toggle('back');
  let file = null, isImage = false;
  const btn = el.querySelector('[data-img]'), note = el.querySelector('#imgnote');
  const build = async () => {
    btn.disabled = true; btn.style.opacity = .5;
    const withAv = el.querySelector('#withav')?.checked;
    // 1) QR « en direct » (lien à scanner avec l'appareil photo, sans photo)
    const url = appBase() + '#c=' + await packPayload(cardPayload(item, withAv));
    const z = el.querySelector('#qrzone');
    try {
      let qr, msg;
      if (url.length <= QR_MAX) { qr = qrcode(0, 'L'); qr.addData(url, 'Byte'); qr.make(); msg = 'À scanner avec l’appareil photo de l’autre téléphone, ou dans Titi-Sti (+ → Scanner une carte). Sans photo.'; }
      else { qr = qrcode(0, 'L'); qr.addData('TS1:' + b45enc(await deflateObj(cardPayload(item, withAv))), 'Alphanumeric'); qr.make(); msg = 'Grande recette : à scanner <b>dans Titi-Sti</b> (+ → Scanner une carte). Sans photo.'; }
      z.innerHTML = `<div class="qr">${qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div><div class="card-meta" style="justify-content:center;text-align:center">${msg}</div>`;
    } catch { z.innerHTML = '<b>Trop long pour un QR code</b><div class="card-meta" style="justify-content:center">Utilisez « Partager ».</div>'; }
    // 2) Fichier de carte (données complètes + photo en pleine qualité)
    const data = { app: APP_ID, type: 'carte', payload: cardPayload(item, withAv), photo: item.photo || null };
    const header = `Carte Titi-Sti : ${f.title}\nEnvoyée par ${Prefs.get('name') || 'quelqu’un'}.\n\nPour l’ajouter : appui long sur ce fichier → Partager → Titi-Sti.\nOu dans Titi-Sti : + → Carte reçue → Choisir le fichier.`;
    file = titiFile(`${fileName(f.title)} - Titi-Sti.txt`, header, data); isImage = false;
    note.textContent = 'Envoie un fichier « Titi-Sti » avec toute la carte, photo comprise.';
    btn.disabled = false; btn.style.opacity = 1;
  };
  await build();
  const av = el.querySelector('#withav'); if (av) av.onchange = build;
  btn.onclick = async () => {
    if (!file) return;
    const text = `${f.title} — carte Titi-Sti. Pour l’ajouter : appui long sur le fichier → Partager → Titi-Sti.`;
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: f.title, text }); return; }
    } catch (e) { if (e.name === 'AbortError') return; console.warn(e); }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Partage indisponible : fichier enregistré dans Téléchargements');
  };
}
async function shareOrDownload(file, title) {
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title }); return true; } } catch (e) { if (e.name === 'AbortError') return false; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Fichier téléchargé'); return true;
}

/* =====================================================================
   Sauvegarde / import de fichiers
   ===================================================================== */
async function exportAll() {
  const data = { app: APP_ID, type: 'sauvegarde', v: 1, exportedAt: new Date().toISOString(), by: Prefs.get('name'), items: S.items };
  const ok = await shareOrDownload(titiFile(`sauvegarde-titi-sti-${today()}.txt`, `Sauvegarde Titi-Sti du ${today()} (${S.items.length} cartes).\nPour restaurer : Titi-Sti → Réglages → Importer une sauvegarde.`, data), 'Sauvegarde Titi-Sti');
  if (ok) { Prefs.set('lastBackup', Date.now()); render(); }
}
// Fichier Titi-Sti = texte lisible + données JSON après un marqueur.
// (Chrome Android refuse de partager les .json : on utilise .txt, accepté par WhatsApp, mail, Quick Share…)
const MARK = '-----TITI-STI-----';
function titiFile(name, header, data) {
  return new File([header + '\n\n' + MARK + '\n' + JSON.stringify(data)], name, { type: 'text/plain' });
}
function parseTitiText(txt) {
  const i = txt.indexOf(MARK);
  return JSON.parse(i >= 0 ? txt.slice(i + MARK.length) : txt);
}
const fileName = (t) => (String(t).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50) || 'carte');
// Reçoit une image ou un fichier (sélectionné, ou partagé vers Titi-Sti depuis WhatsApp…)
async function receiveBlob(blob) {
  const type = blob.type || '', name = blob.name || '';
  if (type === 'application/pdf' || /\.pdf$/i.test(name)) { S.tab = 'recipes'; render(); return importPdf(blob); }
  if (type.startsWith('image/')) {
    let res = null;
    try { res = await withLoading('Lecture de la carte…', () => readCardImage(blob)); } catch { }
    if (res && res.p) return handleIncoming(res.p, res.photo);
    // Pas une carte Titi-Sti : on propose de l'analyser avec Claude
    const dataUrl = await compressImage(await fileToDataURL(blob));
    const a = await previewSheet({ title: 'Image reçue', body: '<p>Aucune carte Titi-Sti détectée dans cette image. Si c’est une carte, essayez plutôt de scanner son QR code (+ → Carte reçue → Scanner). Sinon, Claude peut l’analyser :</p>',
      actions: [['r', 'Importer comme recette (Claude)'], ['b', 'Importer comme bouteille (Claude)'], ['no', 'Annuler', 'sec']] });
    if (a === 'r') { const j = await withLoading('Lecture de l’image…', () => askRecipePhotos([dataUrl])); if (j) editRecipe({ base: cleanRecipe(j), current: null }, '✨ Brouillon rempli par Claude : vérifiez avant d’enregistrer.'); }
    if (a === 'b') { const j = await withLoading('Lecture de l’étiquette…', () => askBottle([dataUrl])); if (j) editBottle({ base: cleanBottle(j), photo: dataUrl }, '✨ Brouillon rempli par Claude : vérifiez avant d’enregistrer.'); }
    return;
  }
  if (type.includes('json') || type.startsWith('text/') || /\.(json|txt)$/i.test(name) || !type) {
    let data; try { data = parseTitiText(await blob.text()); } catch { return toast('Ce fichier n’est pas une carte Titi-Sti'); }
    return receiveData(data);
  }
  toast('Type de fichier non reconnu');
}
function importFile() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = '.txt,text/plain,.json,application/json,image/*,application/pdf,.pdf';
  inp.onchange = async () => { const fs = [...inp.files]; if (fs.length === 1) await receiveBlob(fs[0]); else if (fs.length > 1) await receiveMany(fs); };
  inp.click();
}
async function receiveData(data) {
  {
    if (data.app !== APP_ID) return toast('Ce fichier ne vient pas de l’appli');
    if (data.type === 'carte') return handleIncoming(data.payload, data.photo);
    if (data.type === 'liste') return handleIncoming(data.payload);
    if (data.type === 'sauvegarde') {
      const items = data.items || [];
      if (Sync.on) {
        const by = String(data.by || '').trim();
        if (by && by.toLowerCase() !== me().toLowerCase()) {
          const a = await previewSheet({ title: '⚠️ Ce n’est pas votre sauvegarde',
            body: `<p>Ce fichier a été exporté par <b>${esc(by)}</b>. Vous êtes connecté en tant que <b>${esc(me())}</b> : les notes qu’il contient vous seraient attribuées.</p><p>Importez seulement <b>votre propre</b> sauvegarde, depuis votre téléphone.</p>`,
            actions: [['no', 'Annuler'], ['go', 'Importer quand même', 'danger']] });
          if (a !== 'go') return;
        }
        if (!await confirmSheet(`Importer ${items.length} éléments dans la base commune ? Rien n’est écrasé : ce qui existe déjà est conservé, seuls les éléments manquants (et vos notes manquantes) sont ajoutés.`, 'Importer', false)) return;
        const r = await withLoading('Import dans la base commune…', () => importIntoShared(items));
        if (r) { render(); toast(`${r.added} ajouté${r.added > 1 ? 's' : ''} · ${r.merged} fusionné${r.merged > 1 ? 's' : ''}`); }
        return;
      }
      if (!await confirmSheet(`Importer ${items.length} cartes ? Les cartes existantes plus récentes sont conservées.`, 'Importer', false)) return;
      let n = 0;
      for (const raw of items) { const it = sanitizeItem(raw); if (!it) continue; const cur = byId(it.id); if (!cur || (it.updatedAt || 0) > (cur.updatedAt || 0)) { const keep = it.updatedAt; await Store.put(it); n++; } }
      S.items = await Store.all(); render(); toast(n + ' carte(s) importée(s)');
    }
  }
}

/* =====================================================================
   Bouton + : ajouter / importer
   ===================================================================== */
const scanLabels = () => multiPhoto({ title: 'Photos de l’étiquette', hint: 'Commencez par la face avant (bouteille entière) : elle servira de photo de carte. Ajoutez ensuite l’étiquette arrière pour la description.', max: 3 });
const askBottle = (shots) => askClaude({ system: SYS_BOTTLE, content: [...shots.map(imgBlock), { type: 'text', text: shots.length > 1 ? 'Ces photos montrent la même bouteille (face avant, puis arrière). Identifie-la.' : 'Identifie cette bouteille.' }] });
const askRecipePhotos = (shots) => askClaude({ system: SYS_RECIPE, content: [...shots.map(imgBlock), { type: 'text', text: shots.length > 1 ? 'Ces images sont les pages successives d’une même recette. Extrais la recette complète.' : 'Extrais la recette de cette image.' }] });
function pickPdf() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/pdf,.pdf';
  inp.onchange = () => { const f = inp.files[0]; if (f) importPdf(f); };
  inp.click();
}
async function importPdf(file) {
  if (file.size > 20 * 1024 * 1024) return toast('PDF trop volumineux (20 Mo max)');
  const data = (await fileToDataURL(file)).split(',')[1];
  const j = await withLoading('Claude lit le PDF…', () => askClaude({ system: SYS_RECIPE, content: [
    { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } },
    { type: 'text', text: 'Extrais la recette de ce PDF. S’il en contient plusieurs, prends la principale.' }] }));
  if (j) editRecipe({ base: cleanRecipe(j), current: null }, '✨ Brouillon rempli par Claude depuis le PDF : vérifiez, ajoutez une photo, puis enregistrez.');
}
async function importRecipePhotos(sourceUrl) {
  const shots = await multiPhoto({ title: 'Photos de la recette', hint: 'Fiche manuscrite, livre ou captures d’écran. Une recette longue ? Prenez plusieurs captures, dans l’ordre.', max: 4 });
  if (!shots) return;
  const j = await withLoading('Lecture des photos…', () => askRecipePhotos(shots));
  if (j) editRecipe({ base: cleanRecipe(j), current: null, sourceUrl: sourceUrl || '' }, '✨ Brouillon rempli par Claude : vérifiez, ajoutez une photo du plat, puis enregistrez.');
}
function addMenu() {
  if (S.tab === 'bar') {
    const el = sheet(`<h2>Ajouter une bouteille</h2>
      <button class="menu-item" data-a="label">${ICONS.camera}<span>Photos de l’étiquette<small>Avant (+ arrière) : Claude remplit la fiche</small></span></button>
      <button class="menu-item" data-a="manual">${ICONS.pen}<span>Saisie manuelle</span></button>
      <button class="menu-item" data-a="file">${ICONS.file}<span>Carte reçue<small>Scanner un QR code, ou le fichier reçu par WhatsApp / mail</small></span></button>`);
    el.querySelector('[data-a=label]').onclick = async () => {
      closeTop(); const shots = await scanLabels(); if (!shots) return;
      const j = await withLoading('Lecture de l’étiquette…', () => askBottle(shots));
      if (j) editBottle({ base: cleanBottle(j), photo: shots[0] }, '✨ Brouillon rempli par Claude : vérifiez avant d’enregistrer. La photo n°1 sert de photo de carte (modifiable).');
    };
    el.querySelector('[data-a=manual]').onclick = () => { closeTop(); editBottle({}); };
    el.querySelector('[data-a=file]').onclick = () => { closeTop(); receiveMenu(); };
    return;
  }
  const el = sheet(`<h2>Ajouter une recette</h2>
    <button class="menu-item" data-a="url">${ICONS.link}<span>Depuis un lien<small>Astuce : sur la page, Partager → Titi-Sti</small></span></button>
    <button class="menu-item" data-a="text">${ICONS.text}<span>Coller un texte<small>Message, note, page copiée</small></span></button>
    <button class="menu-item" data-a="photo">${ICONS.camera}<span>Photos / captures d’écran<small>Fiche manuscrite, livre, site qui bloque l’import</small></span></button>
    <button class="menu-item" data-a="pdf">${ICONS.file}<span>Depuis un PDF<small>Page enregistrée en PDF, livre scanné…</small></span></button>
    <button class="menu-item" data-a="manual">${ICONS.pen}<span>Saisie manuelle</span></button>
    <button class="menu-item" data-a="file">${ICONS.file}<span>Carte reçue<small>Scanner un QR code, ou le fichier reçu par WhatsApp / mail</small></span></button>`);
  el.querySelector('[data-a=pdf]').onclick = () => { closeTop(); pickPdf(); };
  el.querySelector('[data-a=url]').onclick = () => { closeTop(); importUrl(); };
  el.querySelector('[data-a=text]').onclick = () => { closeTop(); importText(); };
  el.querySelector('[data-a=photo]').onclick = () => { closeTop(); importRecipePhotos(); };
  el.querySelector('[data-a=manual]').onclick = () => { closeTop(); editRecipe({ base: cleanRecipe({ title: '' }), current: null }); };
  el.querySelector('[data-a=file]').onclick = () => { closeTop(); receiveMenu(); };
}
function importUrl(prefill = '') {
  const el = sheet(`<h2>Importer depuis un lien</h2>
    <div class="field"><input id="iu" type="url" inputmode="url" placeholder="https://www.marmiton.org/…" value="${esc(prefill)}" style="width:100%;border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:13px;font-size:1rem"></div>
    <button class="big-btn" data-go style="margin-top:12px">Importer</button>`);
  const go = async () => {
    const url = el.querySelector('#iu').value.trim(); if (!/^https?:\/\//.test(url)) return toast('Lien invalide');
    closeTop(); await runUrlImport(url);
  };
  el.querySelector('[data-go]').onclick = go;
  if (prefill) go();
}
async function runUrlImport(url) {
  const dup = recipes().find(r => r.sourceUrl === url);
  if (dup && !await confirmSheet('Vous avez déjà importé cette recette (« ' + eff(dup).title + ' »). Importer quand même ?', 'Importer', false)) return;
  const j = await withLoading('Claude lit la recette…', () => askClaude({ system: SYS_RECIPE, useFetch: true, content: `Récupère cette page avec l'outil web_fetch, puis extrais la recette : ${url}` }),
    { label: 'Importer par captures d’écran', hint: 'Certains sites (Marmiton…) bloquent la lecture automatique. Faites des captures d’écran de la recette : Claude les lira.', run: () => importRecipePhotos(url) });
  if (j) { const r = { base: cleanRecipe(j), current: null, sourceUrl: url }; editRecipe(r, '✨ Brouillon rempli par Claude : vérifiez, ajoutez une photo, puis enregistrez.'); }
}
function importText(prefill = '') {
  const el = sheet(`<h2>Coller un texte</h2>
    <div class="field"><textarea id="it" rows="10" placeholder="Collez ici la recette (ingrédients, étapes…)" style="width:100%;border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:12px;font-size:1rem">${esc(prefill)}</textarea></div>
    <button class="big-btn" data-go style="margin-top:12px">Analyser</button>`);
  el.querySelector('[data-go]').onclick = async () => {
    const t = el.querySelector('#it').value.trim(); if (t.length < 20) return toast('Texte trop court');
    closeTop();
    const j = await withLoading('Claude lit la recette…', () => askClaude({ system: SYS_RECIPE, content: 'Voici une recette :\n\n' + t.slice(0, 30000) }));
    if (j) editRecipe({ base: cleanRecipe(j), current: null }, '✨ Brouillon rempli par Claude : vérifiez avant d’enregistrer.');
  };
}
async function withLoading(msg, fn, fallback, errTitle = 'Import impossible') {
  const el = sheet(`<div class="loading"><div class="prog"><i></i><b>${esc(msg)}</b></div><span style="color:var(--muted);font-size:.9rem">Quelques secondes…</span></div>`);
  const bar = el.querySelector('.prog'), fill = bar.querySelector('i'), t0 = Date.now(); let raf = 0;
  const tick = () => { const p = 1 - Math.exp(-(Date.now() - t0) / 7000); fill.style.transform = `scaleX(${0.06 + 0.86 * p})`; raf = requestAnimationFrame(tick); };
  requestAnimationFrame(() => { bar.classList.add('go'); tick(); });
  try {
    const r = await fn(); cancelAnimationFrame(raf);
    if (r) { bar.classList.add('ok'); fill.style.transform = 'scaleX(1)'; bar.querySelector('b').textContent = '✓ C’est prêt'; await new Promise(z => setTimeout(z, motionOK() ? 450 : 0)); }
    if (stack.at(-1)?.el === el) closeTop(); return r;
  }
  catch (e) {
    cancelAnimationFrame(raf);
    if (stack.at(-1)?.el === el) closeTop();
    if (e.message === 'NOKEY') {
      if (await confirmSheet('Ajoutez d’abord votre clé API Claude dans Réglages.', 'Aller aux réglages', false)) { closeAll(); openSettings(); }
    } else if (fallback) {
      const a = await previewSheet({ title: 'Import impossible', body: `<p>${esc(e.message)}</p><p>${esc(fallback.hint)}</p>`, actions: [['fb', fallback.label], ['ok', 'Annuler', 'sec']] });
      if (a === 'fb') fallback.run();
    } else previewSheet({ title: errTitle, body: `<p>${esc(e.message)}</p>`, actions: [['ok', 'OK', 'sec']] });
    return null;
  }
}

/* =====================================================================
   Courses : menu + une seule liste, dans l’ordre de mon parcours
   ===================================================================== */
const AISLES = [
  ['fruits', 'Fruits & légumes', '🥬'], ['pain', 'Boulangerie', '🥖'], ['viande', 'Viande & poisson', '🥩'],
  ['frais', 'Produits laitiers & œufs', '🥛'], ['fromage', 'Fromages', '🧀'], ['traiteur', 'Charcuterie & traiteur', '🥓'],
  ['epicerie', 'Épicerie', '🍝'], ['petitdej', 'Petit-déjeuner', '☕'], ['sucre', 'Biscuits & snacks', '🍫'],
  ['boissons', 'Boissons', '🧃'], ['maison', 'Maison & hygiène', '🧴'], ['monde', 'Produits du monde', '🥢'],
  ['surgeles', 'Surgelés', '🧊'], ['autre', 'Autre', '🛒'],
];
const AISLE = Object.fromEntries(AISLES.map(([k, l, e]) => [k, { label: l, emoji: e }]));
const AISLE_WORDS = {
  fruits: 'pomme;poire;banane;orange;citron;citron vert;clementine;mandarine;raisin;fraise;framboise;myrtille;mure;kiwi;ananas;mangue;avocat;peche;nectarine;abricot;prune;cerise;melon;pasteque;grenade;figue;tomate;tomate cerise;salade;laitue;roquette;mache;epinard;carotte;oignon;oignon rouge;echalote;ail;poireau;courgette;aubergine;poivron;piment;concombre;champignon;pomme de terre;patate;patate douce;brocoli;chou;chou fleur;celeri;fenouil;radis;betterave;haricot vert;petit pois;courge;potiron;butternut;gingembre;persil;basilic;coriandre;ciboulette;menthe;thym;romarin;aneth;sauge;herbe;fruit;legume;asperge;artichaut;endive;citronnelle;pousse de soja;germe',
  pain: 'pain;baguette;tresse;croissant;brioche;pain de mie;petit pain;focaccia;pain complet;pain burger',
  viande: 'viande;boeuf;porc;veau;agneau;poulet;blanc de poulet;dinde;canard;steak;escalope;emince;viande hachee;hache;saucisse;cervelas;filet;cote;roti;poisson;saumon;cabillaud;truite;crevette;moule;calamar;fruits de mer;merguez;cordon bleu',
  frais: 'lait;yaourt;yogourt;creme;creme fraiche;creme entiere;beurre;oeuf;sere;margarine;pate feuilletee;pate a pizza;pate brisee;pate sablee;pate a gateau;fromage blanc;lait entier;drink',
  fromage: 'fromage;gruyere;emmental;mozzarella;parmesan;feta;cheddar;raclette;fondue;comte;brie;camembert;chevre;ricotta;mascarpone;tete de moine;appenzeller;vacherin;sbrinz;grana;burrata;halloumi;cottage',
  traiteur: 'jambon;salami;lard;lardon;bacon;chorizo;viande sechee;pancetta;prosciutto;houmous;quiche;salade preparee;sandwich;terrine;pate de campagne;saucisson',
  epicerie: 'pate;spaghetti;penne;macaroni;lasagne;tagliatelle;fusilli;riz;riz basmati;riz arborio;farine;sucre;sucre glace;sel;poivre;huile;huile d olive;vinaigre;vinaigre balsamique;moutarde;mayonnaise;ketchup;sauce tomate;coulis;conserve;thon;sardine;haricot rouge;haricot blanc;pois chiche;lentille;bouillon;cube;epice;paprika;curry;cumin;cannelle;muscade;levure;maizena;semoule;couscous;quinoa;polenta;chapelure;olive;cornichon;capre;noix;amande;noisette;pignon;raisin sec;vanille;safran;origan;herbes de provence;pesto;passata;puree de tomate;concentre de tomate;bicarbonate;gelatine;chocolat patissier;chocolat noir;cacao en poudre',
  petitdej: 'cafe;the;tisane;cereale;muesli;flocon d avoine;flocon;confiture;miel;nutella;ovomaltine;cacao;biscotte;pate a tartiner',
  sucre: 'biscuit;chocolat;bonbon;chips;cracker;gateau;chewing gum;apero;cacahuete;pop corn;barre;madeleine',
  boissons: 'eau;eau gazeuse;jus;jus d orange;sirop;soda;coca;biere;vin;vin blanc;vin rouge;prosecco;champagne;tonic;limonade;ice tea;the froid;gin;rhum;whisky;vodka;cidre;apero;martini',
  maison: 'papier toilette;papier wc;essuie tout;papier menage;mouchoir;lessive;savon;shampoing;gel douche;dentifrice;brosse a dents;eponge;sac poubelle;poubelle;liquide vaisselle;produit vaisselle;pastille lave vaisselle;papier alu;aluminium;film alimentaire;papier cuisson;deodorant;rasoir;coton;couche;pile;ampoule;nettoyant;javel;adoucissant;serviette;bougie',
  monde: 'sauce soja;soja;nouille;nouilles de riz;wok;sushi;nori;wasabi;pate de curry;lait de coco;coco;tofu;sesame;huile de sesame;sriracha;sauce poisson;nuoc mam;mirin;sake;tortilla;taco;salsa;harissa;ras el hanout;tahini;sauce huitre;galette de riz;riz gluant;feuille de riz;kimchi;sauce hoisin;gochujang',
  surgeles: 'surgele;congele;glace;frite;pizza surgelee;epinard surgele;legumes surgeles;glacon;baton de poisson;sorbet',
};
const AISLE_RULES = Object.entries(AISLE_WORDS)
  .flatMap(([a, ws]) => ws.split(';').map(w => [w.trim(), a]))
  .sort((x, y) => y[0].length - x[0].length)
  .map(([w, a]) => [new RegExp('(^| )' + w.split(' ').map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[sx]?').join(' ') + '( |$)'), a]);
function guessAisle(name) {
  const n = norm(name);
  const learned = Prefs.get('aisleMap') || {};
  if (learned[n]) return learned[n];
  for (const [re, a] of AISLE_RULES) if (re.test(n)) return a;
  return 'autre';
}
/* ---------- Une seule liste de courses + « mon parcours » mémorisé et partagé ---------- */
const DAY = 864e5;
function weekStartOf(ts) {
  const d = new Date(ts + DAY); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime();
}
const fmtDay = (ts) => new Date(ts).toLocaleDateString('fr-CH', { day: 'numeric', month: 'short' }).replace('.', '');
const ORDER_ID = 'list-order';
const isOrderItem = (i) => i.id === ORDER_ID || i.role === 'order';
// Listes « réelles », la plus récente d'abord. La première = la liste en cours, les autres = historique.
const allLists = () => { const ls = S.items.filter(i => i.kind === 'list' && !isOrderItem(i)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); const real = ls.filter(l => !l._tmp); return real.length ? real : ls; };
function listLabel(l) {
  if (l.name) return l.name;
  const t = new Date(l.closedAt || l.createdAt || Date.now()).toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', '');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// Appui long (Android : menu contextuel) → fn ; un toucher simple reste un clic normal
function onLongPress(el, fn) {
  let t = null, fired = false, x0 = 0, y0 = 0;
  const cancel = () => { clearTimeout(t); t = null; };
  el.addEventListener('pointerdown', e => { fired = false; x0 = e.clientX; y0 = e.clientY; cancel(); t = setTimeout(() => { fired = true; try { navigator.vibrate?.(25); } catch { } fn(); }, 480); });
  el.addEventListener('pointermove', e => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) cancel(); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => el.addEventListener(ev, cancel));
  el.addEventListener('contextmenu', e => { e.preventDefault(); if (!fired) { cancel(); fired = true; fn(); } });
  el.addEventListener('click', e => { if (fired) { e.preventDefault(); e.stopImmediatePropagation(); fired = false; } }, true);
}
function newList(extra = {}) {
  const now = Date.now();
  const l = { id: 'list-' + uid(), kind: 'list', createdAt: now, week: weekStartOf(now), name: '', plan: [], items: [], ...extra };
  S.items.push(l); return l;
}
function getList() {
  // Liste « provisoire » (jamais enregistrée) : remplacée dès qu'une vraie liste arrive du NAS
  S.items = S.items.filter(i => !(i._tmp && S.items.some(x => x.kind === 'list' && !x._tmp && !isOrderItem(x))));
  return allLists()[0] || newList({ _tmp: true });
}
async function saveList(l) { await save(l); }
const itemText = (it) => [fmtQty(it.qty), it.unit].filter(Boolean).join(' ');
function addToList(l, ing, from) {
  const n = norm(ing.name); if (!n) return null;
  const ex = l.items.find(x => !x.checked && norm(x.name) === n && (x.unit || '') === (ing.unit || ''));
  if (ex) { if (ex.qty != null && ing.qty != null) ex.qty += ing.qty; else if (ex.qty == null && ing.qty != null) ex.qty = ing.qty; return ex; }
  const it = { id: uid(), name: ing.name, qty: ing.qty ?? null, unit: ing.unit || '', aisle: guessAisle(ing.name), checked: false, from: from || '' };
  l.items.push(it); return it;
}
function addToPlan(l, title, recipeId) {
  if (!title || l.plan.some(p => norm(p.title) === norm(title))) return;
  l.plan.push({ id: uid(), title, recipeId: recipeId || null, done: false });
}
// Dernière fois qu'un plat a été au menu (hors liste donnée) : { days, list } ou null
function lastPlanned(title, recipeId, exceptId) {
  const n = norm(title);
  for (const l of allLists()) {
    if (l.id === exceptId) continue;
    if (l.plan.some(p => (recipeId && p.recipeId === recipeId) || norm(p.title) === n)) return { days: Math.floor((Date.now() - (l.closedAt || l.week || l.createdAt)) / DAY), list: l };
  }
  return null;
}
const agoText = (days) => days < 7 ? 'cette semaine' : days < 14 ? 'il y a 1 semaine' : `il y a ${Math.floor(days / 7)} semaines`;

/* --- Mon parcours : un rang par article (nom normalisé), partagé via un élément synchronisé --- */
function orderItem(create) {
  let o = byId(ORDER_ID);
  if (!o && create) { o = { id: ORDER_ID, kind: 'list', role: 'order', createdAt: 0, name: '', plan: [], items: [] }; S.items.push(o); }
  return o;
}
const orderKey = (n) => { let h = 5381; for (let i = 0; i < n.length; i++) h = ((h << 5) + h + n.charCodeAt(i)) >>> 0; return 'o' + h.toString(36) + n.length.toString(36); };
function rankMap() { const m = new Map(); for (const e of orderItem()?.items || []) if (e.n && Number.isFinite(e.r)) m.set(e.n, e.r); return m; }
function setRank(name, r) {
  const n = norm(name); if (!n) return; const o = orderItem(true);
  const e = o.items.find(x => x.n === n);
  if (e) e.r = r; else o.items.push({ id: orderKey(n), n, r });
}
function renormRanks() {
  const o = orderItem(); if (!o) return;
  [...o.items].sort((a, b) => a.r - b.r).forEach((e, i) => { e.r = (i + 1) * 1000; });
}
const DEFAULT_AISLES = ['fruits', 'pain', 'viande', 'frais', 'fromage', 'traiteur', 'epicerie', 'petitdej', 'sucre', 'boissons', 'maison', 'monde', 'surgeles', 'autre'];
// Articles à acheter : [placés dans mon parcours (triés), à placer (regroupés par rayon deviné)]
function splitTodo(l) {
  const ranks = rankMap(), todo = l.items.filter(i => !i.checked);
  const placed = todo.filter(i => ranks.has(norm(i.name))).sort((a, b) => ranks.get(norm(a.name)) - ranks.get(norm(b.name)));
  const ai = (i) => { const k = DEFAULT_AISLES.indexOf(guessAisle(i.name)); return k < 0 ? 99 : k; };
  const toPlace = todo.filter(i => !ranks.has(norm(i.name))).sort((a, b) => ai(a) - ai(b) || norm(a.name).localeCompare(norm(b.name)));
  return [placed, toPlace, ranks];
}
// Apprentissage : l'ordre dans lequel on a coché en magasin devient l'ordre du parcours
function learnOrder(l) {
  const walk = l.items.filter(i => i.checked && i.ckAt).sort((a, b) => a.ckAt - b.ckAt);
  if (walk.length < 3 || walk[walk.length - 1].ckAt - walk[0].ckAt < 120000) return 0; // tout coché d'un coup : pas un vrai parcours
  const names = [...new Set(walk.map(i => norm(i.name)))], ranks = rankMap();
  const slots = names.filter(n => ranks.has(n)).map(n => ranks.get(n)).sort((a, b) => a - b);
  const maxR = ranks.size ? Math.max(...ranks.values()) : 0, nr = new Map(); let k = 0;
  for (const n of names) if (ranks.has(n)) nr.set(n, slots[k++]);
  names.forEach((n, i) => {
    if (nr.has(n)) return;
    let p = null, q = null;
    for (let j = i - 1; j >= 0; j--) if (nr.has(names[j])) { p = nr.get(names[j]); break; }
    for (let j = i + 1; j < names.length; j++) if (nr.has(names[j])) { q = nr.get(names[j]); break; }
    nr.set(n, p == null && q == null ? maxR + (i + 1) * 1000 : p == null ? q - 1000 : q == null ? p + 1000 : (p + q) / 2);
  });
  let changed = 0;
  for (const [n, r] of nr) if (ranks.get(n) !== r) { setRank(n, r); changed++; }
  return changed;
}
// Articles fréquents : achetés dans au moins 2 des dernières courses, pas déjà sur la liste
function frequentItems(l) {
  const cnt = new Map(), todo = new Set(l.items.filter(i => !i.checked).map(i => norm(i.name)));
  for (const p of allLists().slice(1, 21)) {
    const seen = new Set();
    for (const i of p.items) { const n = norm(i.name); if (!i.checked || seen.has(n)) continue; seen.add(n); const c = cnt.get(n) || { name: i.name, c: 0 }; c.c++; cnt.set(n, c); }
  }
  return [...cnt.entries()].filter(([n, v]) => v.c >= 2 && !todo.has(n)).sort((a, b) => b[1].c - a[1].c).slice(0, 12).map(([, v]) => v.name);
}

let wakeLockCourses = null, flashId = null;
const CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
function renderCourses() {
  const l = getList(), [placed, toPlace] = splitTodo(l), done = l.items.filter(i => i.checked), freq = frequentItems(l);
  const n = placed.length + toPlace.length;
  const row = (it, ranked) => `<div class="c-item ${it.checked ? 'done' : ''} ${it.id === flashId ? 'flash' : ''}" data-row="${it.id}" ${ranked ? 'data-ranked="1"' : ''}>
      ${it.checked ? '<span class="c-grip off"></span>' : `<span class="c-grip" data-grip="${it.id}" aria-label="Déplacer">⠿</span>`}
      <button class="c-text" data-ed="${it.id}">${itemText(it) ? `<b>${esc(itemText(it))}</b> ` : ''}${esc(it.name)}${it.from ? `<small>${esc(it.from)}</small>` : ''}</button>
      <button class="c-check" data-ck="${it.id}" aria-label="Cocher">${it.checked ? '✓' : ''}</button></div>`;
  return `<header class="topbar"><div class="tb-row"><h1>Courses</h1>
      <button class="icon-btn" data-c="hist" aria-label="Historique">${CLOCK}</button>
      <button class="icon-btn" data-c="share" aria-label="Partager">${ICONS.share}</button><button class="icon-btn" data-settings aria-label="Réglages">${ICONS.gear}</button></div></header>
    <div class="courses">
      <section class="box c-plan"><h3>🍽️ Au menu</h3>
        ${l.plan.length ? l.plan.map(p => `<div class="c-dish ${p.done ? 'done' : ''}"><button class="c-check small" data-pd="${p.id}">${p.done ? '✓' : ''}</button>
          <button class="c-text" data-po="${p.id}">${esc(p.title)}${p.recipeId && byId(p.recipeId) ? ' <small>recette ›</small>' : ''}</button><button class="c-x" data-px="${p.id}" aria-label="Retirer">✕</button></div>`).join('') : '<div class="c-empty">Aucun plat prévu pour l’instant.</div>'}
        <form class="c-add" data-form="plan"><input id="c-plan" list="c-recipes" placeholder="Ajouter un plat (ex. Paella)" autocomplete="off"><button aria-label="Ajouter">+</button></form>
        <datalist id="c-recipes">${recipes().map(r => `<option value="${esc(eff(r).title)}">`).join('')}</datalist>
      </section>
      <section class="box c-list"><div class="c-head">${l.items.length ? glassGauge(done.length / l.items.length) : ''}<h3>À acheter ${n ? `<span class="c-count">${n}</span>` : ''}</h3>
          <button class="chip ${wakeLockCourses ? 'on' : ''}" data-c="shop">🛒 En magasin</button></div>
        <form class="c-add" data-form="item"><input id="c-item" placeholder="Ajouter un article (ex. 6 œufs)" autocomplete="off" enterkeyhint="done"><button aria-label="Ajouter">+</button></form>
        ${freq.length ? `<div class="c-freq">${freq.map(f => `<button class="chip" data-fq="${esc(f)}">+ ${esc(f)}</button>`).join('')}</div>` : ''}
        <div class="c-rows">
        ${toPlace.length ? `<div class="c-aisle c-new">🆕 À placer <small>glissez ⠿ à sa place dans votre parcours</small></div>${toPlace.map(i => row(i, false)).join('')}` : ''}
        ${placed.length && toPlace.length ? '<div class="c-aisle">🧭 Mon parcours</div>' : ''}
        ${placed.map(i => row(i, true)).join('')}
        </div>
        ${!n ? (done.length ? '<div class="c-empty c-party">Tout est dans le panier 🎉</div>' : '<div class="c-empty">La liste est vide. Ajoutez des articles ci-dessus, ou depuis une recette (bouton 🛒).</div>') : ''}
        ${done.length ? `<button class="big-btn c-finish" data-c="finish">✓ Courses terminées</button>` : ''}
        ${l.items.length || l.plan.length ? `<button class="c-restart" data-c="restart">↻ Recommencer une liste</button>` : ''}
        ${n ? '<p class="c-tip">Appui long sur un article pour le supprimer</p>' : ''}
        ${done.length ? `<div class="c-aisle">✓ Dans le panier · ${done.length}</div>${done.map(i => row(i, false)).join('')}` : ''}
      </section></div>`;
}
function bindCourses() {
  const l = getList();
  const rerender = async (focusId) => { await saveList(l); render(); flashId = null; if (focusId) { const i = document.getElementById(focusId); i && i.focus(); } };
  document.querySelector('[data-form=item]').onsubmit = async (e) => {
    e.preventDefault(); const v = $('#c-item').value.trim(); if (!v) return;
    const ing = parseIng(v); if (ing) { const it = addToList(l, ing); flashId = it?.id; }
    await rerender('c-item');
  };
  document.querySelector('[data-form=plan]').onsubmit = async (e) => {
    e.preventDefault(); const v = $('#c-plan').value.trim(); if (!v) return;
    const r = recipes().find(x => norm(eff(x).title) === norm(v));
    const last = lastPlanned(r ? eff(r).title : v, r?.id, l.id);
    addToPlan(l, r ? eff(r).title : v, r?.id); await rerender('c-plan');
    const warn = last && last.days < 21 ? `🗓 Déjà au menu ${agoText(last.days)}` : '';
    if (!r) { if (warn) toast(warn); return; }
    if (await confirmSheet(`${warn ? warn + '. ' : ''}Ajouter aussi les ingrédients de « ${eff(r).title} » à la liste ?`, 'Choisir les ingrédients', false)) return addIngredientsSheet(r);
  };
  document.querySelectorAll('[data-fq]').forEach(b => b.onclick = async () => { const it = addToList(l, { name: b.dataset.fq, qty: null, unit: '' }); flashId = it?.id; bump(b); await rerender(); });
  document.querySelectorAll('[data-ck]').forEach(b => b.onclick = async () => {
    const it = l.items.find(x => x.id === b.dataset.ck); it.checked = !it.checked;
    if (it.checked) {
      it.ckAt = Date.now();
      const rowEl = b.closest('.c-item'); rowEl.classList.add('checking'); sparkle(b, 7, ['#5fbf9f', '#2f6f5e', '#f6d365']);
      await new Promise(r => setTimeout(r, motionOK() ? 320 : 0));
      if (!l.items.some(x => !x.checked)) setTimeout(() => { const p = document.querySelector('.c-party'); if (p) sparkle(p, 24); }, 80);
    } else delete it.ckAt;
    await rerender();
  });
  document.querySelectorAll('[data-ed]').forEach(b => {
    b.onclick = () => editListItem(l, l.items.find(x => x.id === b.dataset.ed));
    holdToConfirm(b, b.closest('.c-item'), async () => {
      const it = l.items.find(x => x.id === b.dataset.ed); if (!it) return;
      const idx = l.items.indexOf(it); l.items.splice(idx, 1); await saveList(l); render();
      toast(`🗑 ${it.name} supprimé`, { label: 'Annuler', fn: async () => { const cur = getList(); cur.items.splice(Math.min(idx, cur.items.length), 0, it); flashId = it.id; await saveList(cur); render(); flashId = null; } });
    });
  });
  document.querySelectorAll('[data-grip]').forEach(g => bindDrag(g, l));
  document.querySelectorAll('[data-pd]').forEach(b => b.onclick = async () => { const p = l.plan.find(x => x.id === b.dataset.pd); p.done = !p.done; if (p.done) sparkle(b, 6); await new Promise(r => setTimeout(r, p.done && motionOK() ? 200 : 0)); await rerender(); });
  document.querySelectorAll('[data-px]').forEach(b => b.onclick = async () => { l.plan = l.plan.filter(x => x.id !== b.dataset.px); await rerender(); });
  document.querySelectorAll('[data-po]').forEach(b => b.onclick = () => { const p = l.plan.find(x => x.id === b.dataset.po); if (p.recipeId && byId(p.recipeId)) openRecipe(p.recipeId); });
  document.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => {
    const a = b.dataset.c;
    if (a === 'share') return shareList();
    if (a === 'hist') return openHistory();
    if (a === 'finish') return finishShopping(l);
    if (a === 'restart') return restartList(l);
    if (a === 'shop') {
      if (wakeLockCourses) { try { wakeLockCourses.release(); } catch { } wakeLockCourses = null; toast('Mode magasin désactivé'); }
      else { try { wakeLockCourses = await navigator.wakeLock.request('screen'); wakeLockCourses.addEventListener?.('release', () => { wakeLockCourses = null; }); toast('🛒 Mode magasin : l’écran reste allumé'); } catch { toast('Écran toujours allumé indisponible'); } }
      return render();
    }
  });
  const gz = document.querySelector('.c-glass');
  if (gz) requestAnimationFrame(() => requestAnimationFrame(() => { const to = +gz.dataset.to; gz.style.setProperty('--fill', to); if (to >= 1 && glassPrev < 1) { gz.classList.add('full'); sparkle(gz, 10, ['#9fe3cf', '#5fbf9f', '#f6d365']); } glassPrev = to; }));
  rescueLate(l);
}
// Verre de gin-tonic : se remplit à mesure que le panier se remplit
let glassPrev = 0;
function glassGauge(to) {
  return `<span class="c-glass" data-to="${to.toFixed(3)}" style="--fill:${glassPrev}" title="${Math.round(to * 100)} % dans le panier">
    <svg viewBox="0 0 32 36"><defs><clipPath id="gq"><path d="M5 4h22l-2.6 27.2a3 3 0 0 1-3 2.8H10.6a3 3 0 0 1-3-2.8z"/></clipPath></defs>
      <g clip-path="url(#gq)"><g class="gl-liq"><path class="gl-wave" d="M-32 4q4-3 8 0t8 0 8 0 8 0 8 0 8 0 8 0 8 0V40h-64z"/></g></g>
      <path d="M5 4h22l-2.6 27.2a3 3 0 0 1-3 2.8H10.6a3 3 0 0 1-3-2.8z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M9 8l1.6 20" stroke="#fff" stroke-opacity=".55" stroke-width="1.6" stroke-linecap="round"/></svg></span>`;
}
// Glisser-déposer (poignée ⠿) : la nouvelle place est retenue pour cet article, pour toutes les prochaines listes
function bindDrag(grip, l) {
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const row = grip.closest('.c-item'), box = row.parentElement;
    try { navigator.vibrate?.(15); } catch { }
    const startIdx = [...box.children].indexOf(row);
    let startY = e.clientY, lastY = e.clientY, raf = 0, active = true, tilt = 0, vy = 0, py = e.clientY;
    row.classList.add('dragging'); document.body.classList.add('dragging-on');
    const place = () => {
      row.style.transform = `translateY(${lastY - startY}px) rotate(${tilt.toFixed(2)}deg) scale(1.02)`;
      const me = row.getBoundingClientRect(), mid = me.top + me.height / 2;
      const prev = row.previousElementSibling, next = row.nextElementSibling;
      const move = (ref, before) => { const t0 = row.offsetTop; box.insertBefore(row, before ? ref : ref.nextSibling); startY += row.offsetTop - t0; row.style.transform = `translateY(${lastY - startY}px) rotate(${tilt.toFixed(2)}deg) scale(1.02)`; };
      if (prev && mid < prev.getBoundingClientRect().top + prev.getBoundingClientRect().height / 2) move(prev, true);
      else if (next && mid > next.getBoundingClientRect().top + next.getBoundingClientRect().height / 2) move(next, false);
    };
    const tick = () => {
      if (!active) return;
      vy *= 0.8; py = lastY; const target = motionOK() ? Math.max(-7, Math.min(7, vy * 0.35)) : 0; tilt += (target - tilt) * 0.25;
      row.style.transform = `translateY(${lastY - startY}px) rotate(${tilt.toFixed(2)}deg) scale(1.02)`;
      const bottomZone = innerHeight - 140, sp = lastY < 90 ? -10 : lastY > bottomZone ? 10 : 0;
      if (sp) { const y0 = scrollY; scrollBy(0, sp); startY -= scrollY - y0; place(); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onMove = (ev) => { vy = vy * 0.5 + (ev.clientY - py) * 0.5; py = ev.clientY; lastY = ev.clientY; place(); };
    const onUp = async () => {
      if (!active) return; active = false; cancelAnimationFrame(raf);
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp);
      row.style.transform = ''; row.classList.remove('dragging'); document.body.classList.remove('dragging-on');
      const kids = [...box.children];
      if (kids.indexOf(row) === startIdx && row.dataset.ranked) return;
      const it = l.items.find(x => x.id === row.dataset.row); if (!it) return;
      const ranks = rankMap(), rOf = (el) => { const x = l.items.find(i => i.id === el.dataset.row); return x ? ranks.get(norm(x.name)) : undefined; };
      const i = kids.indexOf(row);
      let p, q;
      for (let j = i - 1; j >= 0; j--) if (kids[j].dataset.ranked) { p = rOf(kids[j]); break; }
      for (let j = i + 1; j < kids.length; j++) if (kids[j].dataset.ranked && kids[j] !== row) { q = rOf(kids[j]); break; }
      let r = p != null && q != null ? (p + q) / 2 : p != null ? p + 1000 : q != null ? q - 1000 : 1000;
      setRank(it.name, r);
      if (p != null && q != null && Math.abs(q - p) < 0.01) renormRanks();
      flashId = it.id; await save(orderItem(true)); render(); flashId = null;
    };
    // Écoute sur la fenêtre : déplacer la ligne dans la page fait perdre la « capture » du doigt
    addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onUp);
  });
}
// Maintenir pour confirmer : une barre rouge se remplit ; lâcher trop tôt la vide, au bout la suppression a lieu
const HOLD_MS = 1100;
function holdToConfirm(el, host, fn) {
  let t = null, t0 = 0, x0 = 0, y0 = 0, fired = false;
  const stop = () => { clearTimeout(t); t = null; host.classList.remove('holding'); };
  el.addEventListener('pointerdown', e => {
    if (e.button > 0) return; fired = false; t0 = Date.now(); x0 = e.clientX; y0 = e.clientY;
    host.style.setProperty('--hold', HOLD_MS + 'ms'); host.classList.add('holding');
    t = setTimeout(() => { fired = true; t = null; try { navigator.vibrate?.([20, 40, 30]); } catch { } host.classList.remove('holding'); host.classList.add('removing'); setTimeout(fn, motionOK() ? 220 : 0); }, HOLD_MS);
  });
  el.addEventListener('pointermove', e => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) stop(); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => el.addEventListener(ev, () => { if (t) stop(); }));
  el.addEventListener('contextmenu', e => e.preventDefault());
  // Un vrai toucher (court) ouvre l'article ; un appui maintenu ne l'ouvre pas
  el.addEventListener('click', e => { if (fired || Date.now() - t0 > 350) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}
function holdDelete(btn, fn) {
  if (!btn) return;
  btn.classList.add('hold-btn');
  btn.onclick = () => { if (!btn.classList.contains('removing')) toast('Maintenez le bouton appuyé pour supprimer'); };
  holdToConfirm(btn, btn, fn);
}
// Recommencer une liste sans l'avoir terminée : on choisit ce qu'on garde
function restartList(l) {
  const left = l.items.filter(i => !i.checked), dishes = l.plan.filter(p => !p.done);
  const el = sheet(`<h2>↻ Nouvelle liste</h2><p style="margin-top:0;color:var(--muted)">La liste actuelle part dans l’historique.</p>
    ${left.length ? `<label class="check" style="padding:10px 4px"><input type="checkbox" id="rs-items" checked> Reporter les ${left.length} article${left.length > 1 ? 's' : ''} non coché${left.length > 1 ? 's' : ''}</label>` : ''}
    ${dishes.length ? `<label class="check" style="padding:10px 4px"><input type="checkbox" id="rs-plan" checked> Garder le menu (${dishes.length} plat${dishes.length > 1 ? 's' : ''})</label>` : ''}
    <button class="big-btn" data-ok style="margin-top:12px">Créer la nouvelle liste</button>`);
  el.querySelector('[data-ok]').onclick = async () => {
    const keepItems = el.querySelector('#rs-items')?.checked, keepPlan = el.querySelector('#rs-plan')?.checked;
    closeAll(); await closeList(l, keepItems ? left : [], keepPlan ? dishes : []);
    toast(keepItems && left.length ? `↻ Nouvelle liste · ${left.length} article${left.length > 1 ? 's' : ''} reporté${left.length > 1 ? 's' : ''}` : '↻ Nouvelle liste');
  };
}
async function closeList(l, carryItems, carryPlan) {
  const learned = learnOrder(l);
  l.closedAt = Date.now();
  const nl = newList();
  for (const i of carryItems) { const { u, ckAt, ...r } = i; nl.items.push({ ...r, id: uid(), checked: false }); }
  for (const p of carryPlan) { const { u, ...r } = p; nl.plan.push({ ...r, id: uid() }); }
  await save(l); await save(nl); if (learned) await save(orderItem(true));
  for (const old of allLists().slice(16)) await remove(old.id); // historique : 15 dernières courses
  render(); return learned;
}
// « Courses terminées » : la liste part dans l'historique, ce qui n'a pas été trouvé passe à la suivante
async function finishShopping(l) {
  const bought = l.items.filter(i => i.checked), left = l.items.filter(i => !i.checked), dishes = l.plan.filter(p => !p.done);
  const msg = `${bought.length} article${bought.length > 1 ? 's' : ''} acheté${bought.length > 1 ? 's' : ''}.`
    + (left.length ? ` ${left.length} pas trouvé${left.length > 1 ? 's' : ''} : gardé${left.length > 1 ? 's' : ''} pour la prochaine fois.` : '')
    + (dishes.length ? ` Le menu (${dishes.length} plat${dishes.length > 1 ? 's' : ''} pas encore cuisiné${dishes.length > 1 ? 's' : ''}) est conservé.` : '');
  if (!await confirmSheet(msg, '✓ Courses terminées', false)) return;
  const learned = await closeList(l, left, dishes);
  toast(learned ? '✓ Courses terminées · parcours mis à jour' : '✓ Courses terminées');
  const p = document.querySelector('.courses'); if (p) sparkle(p, 20);
}
// Un article ajouté sur l'autre téléphone dans une liste déjà terminée → rapatrié dans la liste en cours
async function rescueLate(cur) {
  let moved = 0;
  for (const p of allLists().slice(1, 4)) {
    if (!p.closedAt) continue;
    const late = p.items.filter(i => !i.checked && (i.u || 0) > p.closedAt + 3000);
    if (!late.length) continue;
    for (const i of late) { if (!cur.items.some(x => !x.checked && norm(x.name) === norm(i.name))) { const { u, ...r } = i; cur.items.push({ ...r, id: uid() }); moved++; } }
    p.items = p.items.filter(i => !late.includes(i)); await save(p);
  }
  if (moved) { await save(cur); render(); }
}
function openHistory() {
  const past = allLists().slice(1, 16);
  const el = sheet(`<h2>🕘 Courses passées</h2>
    ${past.length ? past.map(p => { const b = p.items.filter(i => i.checked).length; return `<button class="ld-row" data-open="${p.id}"><b>${esc(listLabel(p))}</b>
      <small>${b} article${b > 1 ? 's' : ''} acheté${b > 1 ? 's' : ''}${p.plan.length ? ' · 🍽️ ' + esc(p.plan.map(x => x.title).join(', ')) : ''}</small></button>`; }).join('')
      : '<div class="c-empty">Pas encore d’historique. Il apparaît après vos premières « Courses terminées ».</div>'}`);
  el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => pastListSheet(byId(b.dataset.open)));
}
function pastListSheet(p) {
  const its = p.items.filter((i, k, a) => a.findIndex(x => norm(x.name) === norm(i.name)) === k);
  const el = sheet(`<h2>${esc(listLabel(p))}</h2><p style="margin-top:0;color:var(--muted)">Cochez ce que vous voulez remettre sur la liste.</p>
    <div style="display:flex;flex-direction:column;gap:6px">${its.map((i, n) => `<label class="check" style="padding:8px 4px;border-bottom:1px solid var(--line)"><input type="checkbox" data-n="${n}"> <span>${itemText(i) ? `<b>${esc(itemText(i))}</b> ` : ''}${esc(i.name)}</span></label>`).join('')}</div>
    <button class="big-btn" data-ok style="margin-top:12px">Ajouter à la liste</button>
    <button class="big-btn danger" data-del style="margin-top:10px">Supprimer de l’historique</button>`);
  el.querySelector('[data-ok]').onclick = async () => {
    const l = getList(); let n = 0;
    el.querySelectorAll('[data-n]').forEach(c => { if (c.checked) { const i = its[+c.dataset.n]; addToList(l, { name: i.name, qty: i.qty, unit: i.unit }, i.from); n++; } });
    if (!n) return toast('Rien de coché');
    await saveList(l); closeAll(); render(); toast(`${n} article${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''}`);
  };
  el.querySelector('[data-del]').onclick = async () => { if (!await confirmSheet(`Supprimer « ${listLabel(p)} » de l’historique ?`, 'Supprimer')) return; await remove(p.id); closeAll(); toast('Supprimé'); };
}
function editListItem(l, it) {
  const el = sheet(`<h2>Modifier l’article</h2>
    <div class="form" style="padding:0">
      <div class="field"><label>Article</label><input id="li-name" value="${esc(it.name)}"></div>
      <div class="row2"><div class="field"><label>Quantité</label><input id="li-qty" inputmode="decimal" value="${it.qty ?? ''}"></div>
        <div class="field"><label>Unité</label><input id="li-unit" value="${esc(it.unit)}" placeholder="g, kg, l, pièce…"></div></div>
      <button class="big-btn" data-ok>Enregistrer</button><button class="big-btn danger" data-del>Supprimer</button></div>`);
  el.querySelector('[data-ok]').onclick = async () => {
    const name = el.querySelector('#li-name').value.trim() || it.name;
    if (norm(name) !== norm(it.name)) { const rk = rankMap(), r = rk.get(norm(it.name)); if (r != null && !rk.has(norm(name))) { setRank(name, r); await save(orderItem(true)); } }
    it.name = name; it.qty = num(el.querySelector('#li-qty').value.replace(',', '.'), 0, 1e6); it.unit = el.querySelector('#li-unit').value.trim(); it.aisle = guessAisle(name);
    await saveList(l); closeTop(); render();
  };
  el.querySelector('[data-del]').onclick = async () => { l.items = l.items.filter(x => x !== it); await saveList(l); closeTop(); render(); };
}
// Quantités « achetables » : pièces arrondies au-dessus, grammes/ml arrondis proprement
function shopQty(q, unit, k) {
  if (q == null) return null; const v = q * k;
  if (Math.abs(k - 1) < 1e-9) return q;
  if (!unit) return Math.ceil(v - 1e-9);
  if (/^(g|ml)$/i.test(unit)) return v < 100 ? Math.ceil(v / 5) * 5 : Math.ceil(v / 10) * 10;
  return Math.round(v * 4) / 4;
}
// Depuis une recette : choisir les ingrédients à ajouter (avec les portions affichées)
function addIngredientsSheet(r, k = 1) {
  const d = eff(r), l = getList();
  const el = sheet(`<h2>🛒 ${esc(d.title)}</h2><p style="margin-top:0;color:var(--muted)">Décochez ce que vous avez déjà à la maison.</p>
    <div style="display:flex;flex-direction:column;gap:6px">${d.ingredients.map((i, n) => `<label class="check" style="padding:8px 4px;border-bottom:1px solid var(--line)"><input type="checkbox" data-n="${n}" checked> <span>${esc(ingLine({ ...i, qty: shopQty(i.qty, i.unit, k) }))}</span></label>`).join('')}</div>
    <label class="check" style="margin-top:8px"><input type="checkbox" id="add-plan" checked> Ajouter « ${esc(d.title)} » au menu de la semaine</label>
    <button class="big-btn" data-ok style="margin-top:10px">Ajouter à la liste</button>`);
  el.querySelector('[data-ok]').onclick = async () => {
    let n = 0;
    el.querySelectorAll('[data-n]').forEach(c => { if (c.checked) { const i = d.ingredients[+c.dataset.n]; addToList(l, { ...i, qty: shopQty(i.qty, i.unit, k) }, d.title); n++; } });
    if (el.querySelector('#add-plan').checked) addToPlan(l, d.title, r.id);
    await saveList(l); closeTop(); render(); toast(`🛒 ${n} ingrédient${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''} aux courses`);
    const tb = document.querySelector('.tabbar [data-tab=courses]'); bump(tb, 'wiggle'); sparkle(tb, 8, ['#5fbf9f', '#2f6f5e', '#f6d365']);
  };
}
// Partage : texte lisible (dans le message) + fichier à importer + QR code en direct
function listText(l) {
  const [placed, toPlace] = splitTodo(l);
  const lines = [`🛒 Courses${Prefs.get('name') ? ' (' + Prefs.get('name') + ')' : ''}`];
  if (l.plan.length) lines.push('', '🍽️ Au menu : ' + l.plan.map(p => p.title).join(', '));
  const add = (its) => its.forEach(i => lines.push(`- ${itemText(i) ? itemText(i) + ' ' : ''}${i.name}`));
  if (toPlace.length) { lines.push('', placed.length ? '🆕 À placer' : '🛒 À acheter'); add(toPlace); }
  if (placed.length) { lines.push('', toPlace.length ? '🧭 Dans l’ordre du magasin' : '🛒 À acheter (ordre du magasin)'); add(placed); }
  return lines.join('\n');
}
const listPayload = (l) => ({ v: 1, k: 'l', id: l.id, by: Prefs.get('name') || 'Quelqu’un', d: {
  plan: l.plan.map(p => ({ t: p.title, r: p.recipeId || undefined, x: p.done ? 1 : undefined })),
  items: l.items.filter(i => !i.checked).map(i => ({ n: i.name, q: i.qty ?? undefined, u: i.unit || undefined, a: i.aisle })) } });
async function shareList() {
  const l = getList(); if (!l.items.length && !l.plan.length) return toast('La liste est vide');
  const p = listPayload(l), text = listText(l);
  const el = sheet(`<h2>Partager la liste</h2>
    <div class="box" style="margin:0 0 12px;white-space:pre-wrap;font-size:.92rem;max-height:30vh;overflow:auto">${esc(text)}</div>
    <button class="big-btn" data-go>${ICONS.share} Partager (WhatsApp, mail…)</button>
    <div class="btn-row" style="margin:10px 0 0"><button class="big-btn sec" data-txt>📝 Vers mes notes</button><button class="big-btn sec" data-copy>📋 Copier</button></div>
    <div style="font-size:.85rem;color:var(--muted);text-align:center;margin:8px 0 14px">Le message contient la liste lisible + un fichier à ouvrir avec Titi-Sti (appui long → Partager → Titi-Sti).</div>
    <div class="section-label" style="padding:0 0 6px">Ou en direct, à scanner</div><div id="lqr" style="display:flex;flex-direction:column;align-items:center;gap:6px"><div class="spinner"></div></div>`);
  const file = titiFile(`Courses - Titi-Sti.txt`, text, { app: APP_ID, type: 'liste', payload: p });
  el.querySelector('[data-go]').onclick = async () => {
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Liste de courses', text }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { if (navigator.share) { await navigator.share({ title: 'Liste de courses', text }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('Liste copiée'); } catch { toast('Partage indisponible'); }
  };
  el.querySelector('[data-txt]').onclick = async () => {
    try { if (navigator.share) { await navigator.share({ title: 'Liste de courses', text }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('Liste copiée : collez-la dans vos notes'); } catch { toast('Copie impossible'); }
  };
  el.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('📋 Liste copiée'); } catch { toast('Copie impossible'); } };
  const z = el.querySelector('#lqr');
  try {
    const url = appBase() + '#c=' + await packPayload(p);
    const qr = qrcode(0, 'L');
    if (url.length <= QR_MAX) qr.addData(url, 'Byte'); else qr.addData('TS1:' + b45enc(await deflateObj(p)), 'Alphanumeric');
    qr.make(); z.innerHTML = `<div class="qr" style="max-width:260px">${qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div><div class="card-meta" style="justify-content:center;text-align:center">${url.length <= QR_MAX ? 'Appareil photo ou Titi-Sti (+ → Carte reçue → Scanner)' : 'À scanner dans Titi-Sti (+ → Carte reçue → Scanner)'}</div>`;
  } catch { z.innerHTML = '<div class="card-meta">Liste trop longue pour un QR code : utilisez « Partager ».</div>'; }
}
async function incomingList(p) {
  const d = p.d || {};
  const plan = (Array.isArray(d.plan) ? d.plan : []).slice(0, 100).map(x => ({ title: str(x?.t, 200), done: !!x?.x })).filter(x => x.title);
  const items = (Array.isArray(d.items) ? d.items : []).slice(0, 500).map(x => ({ name: str(x?.n, 200), qty: num(x?.q, 0, 1e6), unit: str(x?.u, 40), aisle: AISLE[x?.a] ? x.a : null })).filter(x => x.name);
  const l = getList();
  const a = await previewSheet({ title: 'Liste de courses de ' + p.by,
    body: `<div class="draft-note">${items.length} article${items.length > 1 ? 's' : ''}${plan.length ? ` · au menu : ${esc(plan.map(x => x.title).join(', '))}` : ''}</div><p>Seuls les articles qui ne sont pas déjà sur votre liste sont ajoutés.</p>`,
    actions: [['merge', 'Ajouter à ma liste'], ['no', 'Annuler', 'sec']] });
  if (a !== 'merge') return;
  for (const x of plan) { const r = recipes().find(z => norm(eff(z).title) === norm(x.title)); addToPlan(l, x.title, r?.id); }
  for (const x of items) {
    if (l.items.some(i => !i.checked && norm(i.name) === norm(x.name))) continue;
    l.items.push({ id: uid(), name: x.name, qty: x.qty, unit: x.unit, aisle: x.aisle || guessAisle(x.name), checked: false, from: '' });
  }
  await saveList(l); closeAll(); S.tab = 'courses'; render(); toast('Liste ajoutée');
}
function sanitizeList(it) {
  if (it.id === ORDER_ID || it.role === 'order') return null;
  const createdAt = num(it.createdAt, 0, 1e14) || Date.now();
  return { id: it.id === 'courses' ? 'courses' : safeId(it.id), kind: 'list', createdAt, updatedAt: num(it.updatedAt, 0, 1e14) || 0,
    week: num(it.week, 0, 1e14) || weekStartOf(createdAt), name: str(it.name, 80), closedAt: num(it.closedAt, 0, 1e14) || undefined,
    plan: (Array.isArray(it.plan) ? it.plan : []).slice(0, 100).map(x => ({ id: safeId(x?.id), title: str(x?.title, 200), recipeId: (typeof x?.recipeId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x.recipeId)) ? x.recipeId : null, done: !!x?.done })).filter(x => x.title),
    items: (Array.isArray(it.items) ? it.items : []).slice(0, 500).map(x => ({ id: safeId(x?.id), name: str(x?.name, 200), qty: num(x?.qty, 0, 1e6), unit: str(x?.unit, 40), aisle: AISLE[x?.aisle] ? x.aisle : 'autre', checked: !!x?.checked, from: str(x?.from, 200) })).filter(x => x.name) };
}
/* =====================================================================
   Exemples (premier lancement)
   ===================================================================== */
function seed() {
  const mk = (o) => ({ createdAt: Date.now(), demo: true, ...o });
  return [
    mk({ id: uid(), kind: 'recipe', favorite: true, photo: null, sourceUrl: '', current: null, origin: null, mine: { rating: 9, comment: 'La meilleure, à refaire pour les anniversaires.', tastedAt: '' }, others: [], base: {
      title: 'Tarte au citron meringuée', category: 'dessert', servings: 6, prepMin: 40, cookMin: 25, difficulty: 'Moyen',
      ingredients: [{ qty: 1, unit: '', name: 'pâte sablée' }, { qty: 3, unit: '', name: 'citrons jaunes' }, { qty: 150, unit: 'g', name: 'sucre' }, { qty: 3, unit: '', name: 'œufs' }, { qty: 80, unit: 'g', name: 'beurre' }, { qty: 20, unit: 'g', name: 'maïzena' }],
      steps: ['Préchauffer le four à 180 °C et cuire la pâte à blanc 15 minutes.', 'Presser les citrons, mélanger le jus avec 100 g de sucre, les jaunes et la maïzena.', 'Cuire à feu doux en remuant jusqu’à épaississement, puis ajouter le beurre.', 'Verser la crème sur le fond de tarte.', 'Monter les blancs en neige ferme avec le reste du sucre, étaler sur la tarte.', 'Dorer 8 à 10 minutes au four.'],
      tags: ['classique'], notes: '' } }),
    mk({ id: uid(), kind: 'recipe', favorite: false, photo: null, sourceUrl: '', current: null, origin: null, mine: { rating: 7.5, comment: '', tastedAt: '' }, others: [], base: {
      title: 'Gin tonic concombre-poivre', category: 'boisson', servings: 1, prepMin: 3, cookMin: null, difficulty: 'Facile',
      ingredients: [{ qty: 5, unit: 'cl', name: 'gin' }, { qty: 15, unit: 'cl', name: 'tonic' }, { qty: 3, unit: 'tranches', name: 'concombre' }, { qty: 1, unit: 'pincée', name: 'poivre noir concassé' }],
      steps: ['Remplir un grand verre de glaçons.', 'Ajouter le gin et les tranches de concombre.', 'Compléter avec le tonic en le versant le long d’une cuillère.', 'Finir avec le poivre.'],
      tags: ['apéro'], notes: '' } }),
    mk({ id: uid(), kind: 'bottle', photo: null, others: [], mine: { rating: 9.5, comment: 'Très floral, parfait avec un tonic neutre.', tastedAt: '2026-06-14' },
      base: { name: 'Gin du Jardin (exemple)', category: 'gin', brand: 'Distillerie exemple', country: 'France', abv: 43, price: 39, description: 'Notes de genièvre, agrumes et fleur de sureau.', extra: { botanicals: 'Genièvre, citron, sureau', tonic: 'Tonic neutre', garnish: 'Zeste de citron' } } }),
    mk({ id: uid(), kind: 'bottle', photo: null, others: [{ author: 'Elle', rating: 8, comment: 'Plus sec que je pensais.', at: '2026-07-01' }], mine: { rating: 7.5, comment: '', tastedAt: '' },
      base: { name: 'London Dry (exemple)', category: 'gin', brand: 'Exemple & Fils', country: 'Royaume-Uni', abv: 47, price: 28, description: 'Classique, très genièvre.', extra: { botanicals: 'Genièvre, coriandre', tonic: 'Indian tonic', garnish: 'Citron vert' } } }),
    mk({ id: uid(), kind: 'bottle', photo: null, others: [], mine: { rating: 8.5, comment: '', tastedAt: '' },
      base: { name: 'Rhum ambré 8 ans (exemple)', category: 'rhum', brand: 'Exemple', country: 'Martinique', abv: 42, price: 45, description: 'Vanille, bois, fruits secs.', extra: { age: '8 ans', origin: 'Canne (agricole)', spiced: 'Non' } } }),
    mk({ id: uid(), kind: 'bottle', photo: null, others: [], mine: { rating: 6, comment: '', tastedAt: '' },
      base: { name: 'Sirop de sureau maison', category: 'sirop', brand: 'Fait maison', country: 'France', abv: 0, price: null, description: '', extra: { flavor: 'Sureau', usage: 'Gin tonic, limonade' } } }),
  ];
}

/* =====================================================================
   Démarrage
   ===================================================================== */
async function checkIncoming() {
  const h = location.hash;
  if (h.startsWith('#c=')) {
    try { history.replaceState(null, '', appBase()); } catch { }
    try { await handleIncoming(await unpackPayload(h.slice(3))); } catch (e) { console.error(e); toast('Carte illisible'); }
    return;
  }
  const sp = new URLSearchParams(location.search);
  // Partage Android vers Titi-Sti (image, fichier, lien, texte) : déposé par le service worker
  if (sp.has('inbox')) {
    try { history.replaceState(null, '', appBase()); } catch { }
    try {
      const c = await caches.open('titi-inbox');
      const mr = await c.match('inbox-meta'); const meta = mr ? await mr.json() : {};
      const files = [];
      for (const [i, f] of (meta.files || []).entries()) { const r = await c.match('inbox-file-' + i); if (r) files.push(new File([await r.blob()], f.name || 'partage', { type: f.type || '' })); await c.delete('inbox-file-' + i); }
      await c.delete('inbox-meta');
      if (files.length === 1) return receiveBlob(files[0]);
      if (files.length > 1) return receiveMany(files);
      const txt = ((meta.url || '') + ' ' + (meta.text || '')).trim();
      const m = txt.match(/https?:\/\/\S+/);
      if (m) { S.tab = 'recipes'; render(); return importUrl(m[0]); }
      if (txt) { S.tab = 'recipes'; render(); return importText(txt); }
    } catch (e) { console.error(e); toast('Partage illisible'); }
    return;
  }
  // Ancien partage (GET) : ?url=…&text=…
  if (sp.has('url') || sp.has('text')) {
    const blob = (sp.get('url') || '') + ' ' + (sp.get('text') || '');
    try { history.replaceState(null, '', appBase()); } catch { }
    const m = blob.match(/https?:\/\/\S+/);
    if (m) { S.tab = 'recipes'; render(); importUrl(m[0]); }
    else if (blob.trim()) { S.tab = 'recipes'; render(); importText(blob.trim()); }
  }
}
// Bandeau « Nouvelle mise à jour dispo » : compare la version installée à version.json en ligne
let updateShown = false;
async function checkUpdate() {
  if (updateShown || !navigator.onLine) return;
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const { version } = await r.json();
    if (version && version !== APP_VERSION) showUpdateBanner(version);
  } catch { }
}
function showUpdateBanner(v) {
  updateShown = true;
  const b = document.createElement('div'); b.className = 'update-banner';
  b.innerHTML = `<span>✨ Nouvelle mise à jour dispo ! <small>(v${esc(v)})</small></span><button>Actualiser</button>`;
  b.querySelector('button').onclick = async () => {
    b.querySelector('button').textContent = '…';
    try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update(); } catch { }
    try { const keys = await caches.keys(); await Promise.all(keys.filter(k => k.startsWith('titi-sti-')).map(k => caches.delete(k))); } catch { }
    location.reload();
  };
  document.body.appendChild(b);
}
function askName() {
  const el = sheet(`<h2>Bienvenue dans Titi-Sti 👋</h2><p style="margin-top:0">Votre prénom apparaîtra sur les cartes que vous partagez.</p>
    <div class="field"><input id="nm" placeholder="Votre prénom" style="width:100%;border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:13px;font-size:1.05rem"></div>
    <button class="big-btn" data-ok style="margin-top:12px">C’est parti</button>`);
  el.querySelector('[data-ok]').onclick = () => { const v = el.querySelector('#nm').value.trim(); if (!v) return toast('Indiquez un prénom'); Prefs.set('name', v); closeTop(); };
}
addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 8), { passive: true });
// Aperçu seulement : illustrations pour les cartes d'exemple (montrer l'effet verre sur des images)
async function demoPhotos() {
  const its = S.items.filter(i => i.demo && !i.photo); if (!its.length) return;
  const pal = [['#f6d365', '#fda085'], ['#84fab0', '#2f8f6b'], ['#a18cd1', '#5b3c88'], ['#fbc2eb', '#d2557f'], ['#ffd194', '#c7801f'], ['#30cfd0', '#2f7fb5']];
  for (const [k, it] of its.entries()) {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1100; const g = c.getContext('2d'), p = pal[k % pal.length];
    const gr = g.createLinearGradient(0, 0, 900, 1100); gr.addColorStop(0, p[0]); gr.addColorStop(1, p[1]); g.fillStyle = gr; g.fillRect(0, 0, 900, 1100);
    if (it.kind === 'bottle') { g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(330, 150, 240, 880); g.fillStyle = 'rgba(255,255,255,.88)'; g.fillRect(350, 520, 200, 260); }
    else { g.fillStyle = 'rgba(255,245,215,.92)'; g.beginPath(); g.arc(450, 560, 330, 0, 7); g.fill(); g.fillStyle = 'rgba(250,205,70,.95)'; g.beginPath(); g.arc(450, 560, 265, 0, 7); g.fill(); }
    it.photo = await compressImage(c.toDataURL('image/jpeg', .85)); await save(it);
  }
}
async function start() {
  Prefs.load(); applyLook();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyLook);
  await Store.open();
  S.items = await Store.all();
  const nas = await initSync();
  for (const it of S.items) snaps.set(it.id, snapOf(it));
  if (!nas && !Prefs.get('seeded') && !S.items.length) { for (const it of seed()) await save(it); Prefs.set('seeded', true); }
  document.querySelectorAll('.tabbar button').forEach(b => b.onclick = () => {
    closeAll(); const changed = S.tab !== b.dataset.tab; S.tab = b.dataset.tab; S.q = '';
    const m = $('#main'); if (changed) { m.classList.remove('enter'); void m.offsetWidth; m.classList.add('enter'); setTimeout(() => m.classList.remove('enter'), 900); }
    render(); scrollTo(0, 0);
  });
  $('#fab').onclick = addMenu;
  let framed = false; try { framed = window.self !== window.top; } catch { framed = true; }
  if (framed && !Sync.on) await demoPhotos();
  if (framed) { const d = document.createElement('div'); d.className = 'preview-banner'; d.textContent = 'Aperçu : l’import Claude, le partage et la sauvegarde ne marchent qu’une fois l’appli installée sur le téléphone.'; document.body.prepend(d); }
  render();
  if (Sync.on) {
    const u = Prefs.get('user');
    if (!u) askUser();
    else if (Sync.ok && !Sync.users.some(x => x.toLowerCase() === u.toLowerCase()))
      fetch('api/users', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: u }) }).catch(() => { });
    syncNow();
  }
  else if (!Prefs.get('name') && !location.hash.startsWith('#c=')) askName();
  await checkIncoming();
  window.addEventListener('hashchange', checkIncoming);
  checkUpdate();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
  setInterval(checkUpdate, 30 * 60 * 1000);
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) { try { navigator.serviceWorker.register('sw.js').catch(() => { }); } catch { } }
}
start();
