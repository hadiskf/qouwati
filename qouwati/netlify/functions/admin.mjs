// Qouwati editor – server side of qouwati.com/admin
//
// Aya signs in with ONE username + password (no GitHub account). Every save is written
// to the content files in GitHub with a key only this function holds; Netlify then
// rebuilds the site (about a minute).
//
// Netlify → Site configuration → Environment variables (set by Hadi, never in the code):
//   ADMIN_USERNAME   the editor's username
//   ADMIN_PASSWORD   the editor's password (at least 10 characters)
//   GITHUB_TOKEN     fine-grained GitHub token: only repo hadiskf/qouwati, "Contents: Read and write"
// Optional: GITHUB_REPO (default hadiskf/qouwati), GITHUB_BRANCH (main), CONTENT_ROOT (qouwati/)
//
// Routes (all under /api/admin):
//   POST login {username,password} · POST logout · GET me
//   GET content · PUT file {path,data,sha} · DELETE file {path,sha} · POST upload {name,data}
//   GET history · POST undo {sha} · GET stats?days=30
import crypto from 'node:crypto';
import { readDay } from './stats.mjs';

export const config = { path: ['/api/admin', '/api/admin/*'] };

const env = k => (globalThis.Netlify?.env?.get?.(k) ?? process.env[k] ?? '');
const REPO = () => env('GITHUB_REPO') || 'hadiskf/qouwati';
const BRANCH = () => env('GITHUB_BRANCH') || 'main';
const ROOT = () => (env('CONTENT_ROOT') || 'qouwati/').replace(/^\/+/, '');
const API = () => env('GITHUB_API') || 'https://api.github.com';

const COOKIE = 'qa_session';
const SESSION_DAYS = 14;
const MAX_FAILS = 5, LOCK_MIN = 15, GLOBAL_MAX_FAILS = 100;   // per connection, and across everyone

// ── helpers ────────────────────────────────────────────────────────────────
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
});
const b64u = b => Buffer.from(b).toString('base64url');
const sha = s => crypto.createHash('sha256').update(s).digest();
const same = (a, b) => crypto.timingSafeEqual(sha(String(a)), sha(String(b)));

function configured() {
  return env('ADMIN_USERNAME') && env('ADMIN_PASSWORD').length >= 10 && env('GITHUB_TOKEN');
}
// Changing the password (or the GitHub key) signs everyone out.
const secret = () => sha('qouwati-editor|' + env('ADMIN_PASSWORD') + '|' + env('GITHUB_TOKEN') + '|' + env('ADMIN_USERNAME'));

function makeSession() {
  const payload = b64u(JSON.stringify({ u: env('ADMIN_USERNAME'), exp: Date.now() + SESSION_DAYS * 864e5 }));
  const sig = b64u(crypto.createHmac('sha256', secret()).update(payload).digest());
  return payload + '.' + sig;
}
function validSession(req) {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
  if (!m) return false;
  const [payload, sig] = m[1].split('.');
  if (!payload || !sig) return false;
  const good = b64u(crypto.createHmac('sha256', secret()).update(payload).digest());
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return false;
  try {
    const p = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return p.exp > Date.now() && p.u === env('ADMIN_USERNAME');
  } catch { return false; }
}
function cookie(value, maxAge) {
  const secure = env('ADMIN_INSECURE_COOKIE') === '1' ? '' : '; Secure';   // only for local testing
  return `${COOKIE}=${value}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

// Requests that change something must come from the editor page itself.
function sameOrigin(req) {
  const origin = req.headers.get('origin');
  if (!origin) return req.headers.get('sec-fetch-site') === 'same-origin';
  try { return new URL(origin).host === new URL(req.url).host; } catch { return false; }
}

// ── failed sign-in tracking (Netlify Blobs, memory as fallback) ────────────
const memory = new Map();
let store = null;
async function getStoreSafe() {
  if (store !== null) return store;
  try { const { getStore } = await import('@netlify/blobs'); store = getStore('qouwati-editor'); await store.get('ping'); }
  catch { store = false; }
  return store;
}
async function readFails(key) {
  const s = await getStoreSafe();
  try { if (s) return (await s.get(key, { type: 'json' })) || { n: 0, until: 0, first: Date.now() }; } catch { /* fall through */ }
  return memory.get(key) || { n: 0, until: 0, first: Date.now() };
}
async function writeFails(key, v) {
  memory.set(key, v);
  const s = await getStoreSafe();
  try { if (s) await s.setJSON(key, v); } catch { /* memory only */ }
}
async function lockedFor(ip) {
  const now = Date.now();
  for (const key of ['fail:' + ip, 'fail:all']) {
    const f = await readFails(key);
    if (f.until > now) return Math.ceil((f.until - now) / 60000);
  }
  return 0;
}
async function noteFail(ip) {
  const now = Date.now();
  for (const [key, max] of [['fail:' + ip, MAX_FAILS], ['fail:all', GLOBAL_MAX_FAILS]]) {
    let f = await readFails(key);
    if (now - f.first > LOCK_MIN * 60000) f = { n: 0, until: 0, first: now };
    f.n += 1;
    if (f.n >= max) f = { n: 0, until: now + LOCK_MIN * 60000, first: now };
    await writeFails(key, f);
  }
}
async function clearFails(ip) { await writeFails('fail:' + ip, { n: 0, until: 0, first: Date.now() }); }

// ── GitHub ─────────────────────────────────────────────────────────────────
async function gh(path, opts = {}) {
  const r = await fetch(API() + path, {
    ...opts,
    headers: {
      authorization: 'Bearer ' + env('GITHUB_TOKEN'), accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28', 'user-agent': 'qouwati-editor',
      ...(opts.body ? { 'content-type': 'application/json' } : {}),
    },
  });
  const text = await r.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: r.status, data };
}
function ghError(r) {
  if (r.status === 401) return json(502, { error: 'The website\'s GitHub key is missing or has expired. Hadi needs to renew GITHUB_TOKEN in Netlify.' });
  if (r.status === 403 || r.status === 404) return json(502, { error: 'The website\'s GitHub key cannot write to the repository. Hadi needs to check GITHUB_TOKEN permissions.' });
  if (r.status === 409 || r.status === 422) return json(409, { error: 'This was changed somewhere else since you opened it. Reload and try again.' });
  return json(502, { error: 'GitHub did not respond as expected (' + r.status + '). Try again in a minute.' });
}

// ── what may be saved ──────────────────────────────────────────────────────
const SITE_FILES = ['settings', 'photos', 'site', 'topics', 'tips', 'faqs', 'affirmations', 'resources'];

// website settings – same rules as tools/site_settings.py and assets/site-config.js
const S_COLORS = ['deep', 'char', 'mid', 'mocha', 'taupe', 'gold', 'bg', 'surface', 'sand'];
const S_FONTS = {
  head: ['Cormorant Garamond', 'Playfair Display', 'Lora', 'Fraunces', 'DM Serif Display', 'Libre Baskerville'],
  body: ['Jost', 'Inter', 'Nunito Sans', 'Lato', 'Work Sans', 'Poppins'],
  ar_head: ['Noto Naskh Arabic', 'Amiri', 'El Messiri', 'Reem Kufi', 'Markazi Text'],
  ar_body: ['IBM Plex Sans Arabic', 'Tajawal', 'Cairo', 'Almarai', 'Noto Kufi Arabic', 'Readex Pro'],
};
const S_SECTIONS = ['hero', 'affirmation', 'start', 'about', 'tips', 'diary', 'breathing', 'gratitude', 'testimonials', 'faq', 'contact'];
const S_KEY = /^[a-z0-9_.:-]{1,60}$/i;
const S_HREF = /^(https:\/\/[^\s"'<>]+|mailto:[^\s"'<>]+|tel:[+\d\s()-]+|#[A-Za-z][\w-]*|\/[\w\-./?=&#%]*)$/;
function cleanSiteCfg(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Bad('Empty website settings');
  const pairs = (o, max, keyOk, n, name) => {
    if (o === undefined) return {};
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Bad(name + ' are not valid');
    const e = Object.entries(o); if (e.length > max) throw new Bad('Too many ' + name);
    const out = {};
    for (const [k, v] of e) {
      if (!keyOk(k) || !v || typeof v !== 'object') throw new Bad(name + ': "' + String(k).slice(0, 40) + '" is not allowed');
      const en = str(v.en, n, name).trim(), ar = str(v.ar, n, name).trim();
      if (en || ar) out[k] = { en, ar };
    }
    return out;
  };
  const texts = pairs(d.texts, 500, k => S_KEY.test(k), 3000, 'Texts');
  const words = pairs(d.words, 200, k => typeof k === 'string' && k.length > 0 && k.length <= 300, 1000, 'Labels');
  if (d.hidden !== undefined && !Array.isArray(d.hidden)) throw new Bad('Hidden items are not valid');
  const hidden = [...new Set((d.hidden || []).slice(0, 500).filter(h => typeof h === 'string' && S_KEY.test(h)))].sort();
  const links = {};
  if (d.links !== undefined) {
    if (!d.links || typeof d.links !== 'object' || Array.isArray(d.links)) throw new Bad('Links are not valid');
    const e = Object.entries(d.links); if (e.length > 300) throw new Bad('Too many links');
    for (const [k, v] of e) {
      const h = str(v, 500, 'Link').trim(); if (!h) continue;
      if (!S_KEY.test(k)) throw new Bad('Link "' + String(k).slice(0, 40) + '" is not allowed');
      if (!S_HREF.test(h)) throw new Bad('Link "' + h.slice(0, 60) + '" must start with https://, mailto:, tel:, # or /');
      links[k] = h;
    }
  }
  if (d.order !== undefined && !Array.isArray(d.order)) throw new Bad('Section order is not valid');
  const order = [...new Set((d.order || []).filter(i => S_SECTIONS.includes(i)))];
  const theme = d.theme && typeof d.theme === 'object' ? d.theme : {};
  const colors = {}, fonts = {};
  for (const [k, v] of Object.entries(theme.colors || {})) {
    if (!S_COLORS.includes(k) || typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new Bad('Colour "' + String(k).slice(0, 20) + '" is not valid');
    colors[k] = v.toLowerCase();
  }
  for (const [k, v] of Object.entries(theme.fonts || {})) {
    if (!S_FONTS[k] || !S_FONTS[k].includes(v)) throw new Bad('Font "' + String(v).slice(0, 40) + '" is not available');
    fonts[k] = v;
  }
  const chat = d.chat && typeof d.chat === 'object' ? d.chat : {};
  return {
    texts, words, hidden, links, order, theme: { colors, fonts },
    chat: { enabled: chat.enabled !== false, greeting: str(chat.greeting, 300, 'Greeting').trim(), greeting_ar: str(chat.greeting_ar, 300, 'Arabic greeting').trim() },
  };
}
const ART = ['ripples', 'crescent', 'circles', 'leaf', 'sun'];
const RES_TYPES = ['Book', 'App', 'Crisis Line'];

class Bad extends Error {}
const str = (v, max, name, required = false) => {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw new Bad(name + ' must be text');
  v = v.replace(/\r\n?/g, '\n');
  if (v.length > max) throw new Bad(name + ' is too long (max ' + max + ' characters)');
  if (required && !v.trim()) throw new Bad(name + ' is required');
  return v;
};
const httpsOrEmpty = (v, name) => {
  v = str(v, 500, name).trim();
  if (v && !/^https:\/\/[^\s"'<>]+$/.test(v)) throw new Bad(name + ' must start with https://');
  return v;
};
function list(data, max, fn) {
  if (!data || !Array.isArray(data.items)) throw new Bad('Missing list');
  if (data.items.length > max) throw new Bad('Too many items (max ' + max + ')');
  return { items: data.items.map((it, i) => { if (!it || typeof it !== 'object') throw new Bad('Item ' + (i + 1) + ' is empty'); return fn(it, i + 1); }) };
}

function cleanPost(p) {
  if (!p || typeof p !== 'object') throw new Bad('Empty entry');
  const date = str(p.date, 10, 'Date', true);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Bad('Date must look like 2026-12-31');
  const image = str(p.image, 300, 'Photo').trim();
  if (image && !/^\/assets\/uploads\/[\w.-]+\.(webp|jpe?g|png)$/i.test(image)) throw new Bad('Photo path is not allowed');
  return {
    title: str(p.title, 200, 'English title', true).trim(),
    title_ar: str(p.title_ar, 200, 'Arabic title').trim(),
    date,
    tag: str(p.tag, 60, 'Topic', true).trim(),
    draft: p.draft === true,
    excerpt: str(p.excerpt, 800, 'English summary').trim(),
    excerpt_ar: str(p.excerpt_ar, 800, 'Arabic summary').trim(),
    body: str(p.body, 60000, 'English text'),
    body_ar: str(p.body_ar, 60000, 'Arabic text'),
    image,
  };
}

function cleanSite(name, d) {
  switch (name) {
    case 'settings': {
      if (!d || typeof d !== 'object') throw new Bad('Empty settings');
      const email = str(d.email, 120, 'Email', true).trim();
      if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) throw new Bad('Email address looks wrong');
      const wa = str(d.whatsapp, 20, 'WhatsApp').trim();
      if (wa && !/^\d{6,15}$/.test(wa)) throw new Bad('WhatsApp: digits only, with country code (e.g. 96170861490)');
      return {
        calendly_url: httpsOrEmpty(d.calendly_url, 'Booking link'),
        email,
        phone: str(d.phone, 40, 'Phone').trim(),
        whatsapp: wa,
        instagram: str(d.instagram, 40, 'Instagram').trim().replace(/^@/, '').replace(/[^\w.]/g, ''),
        location: str(d.location, 80, 'Location').trim(),
        location_ar: str(d.location_ar, 80, 'Arabic location').trim(),
      };
    }
    case 'site': return cleanSiteCfg(d);
    case 'photos': {
      if (!d || typeof d !== 'object') throw new Bad('Empty photos');
      const out = {};
      for (const k of ['hero', 'portrait', 'share']) {
        const v = str(d[k], 300, 'Photo').trim();
        if (v && !/^\/assets\/uploads\/[\w.-]+\.(webp|jpe?g|png)$/i.test(v)) throw new Bad('Photo path is not allowed');
        out[k] = v;
      }
      return out;
    }
    case 'topics': {
      const out = list(d, 40, (t, i) => ({
        name: str(t.name, 60, 'Topic ' + i + ' English name', true).trim(),
        name_ar: str(t.name_ar, 60, 'Topic ' + i + ' Arabic name').trim(),
        art: ART.includes(t.art) ? t.art : 'sun',
      }));
      if (!out.items.length) throw new Bad('Keep at least one topic');
      const seen = new Set();
      for (const t of out.items) { const k = t.name.toLowerCase(); if (seen.has(k)) throw new Bad('Topic "' + t.name + '" is listed twice'); seen.add(k); }
      return out;
    }
    case 'tips': return list(d, 100, (t, i) => ({
      title: str(t.title, 300, 'Tip ' + i, true).trim(), text: str(t.text, 1000, 'Tip ' + i + ' explanation').trim(),
      title_ar: str(t.title_ar, 300, 'Tip ' + i + ' Arabic').trim(), text_ar: str(t.text_ar, 1000, 'Tip ' + i + ' Arabic explanation').trim(),
    }));
    case 'faqs': return list(d, 60, (t, i) => ({
      q: str(t.q, 300, 'Question ' + i, true).trim(), a: str(t.a, 2000, 'Answer ' + i, true).trim(),
      q_ar: str(t.q_ar, 300, 'Question ' + i + ' Arabic').trim(), a_ar: str(t.a_ar, 2000, 'Answer ' + i + ' Arabic').trim(),
    }));
    case 'affirmations': return list(d, 200, (t, i) => ({
      text: str(t.text, 300, 'Affirmation ' + i, true).trim(), text_ar: str(t.text_ar, 300, 'Affirmation ' + i + ' Arabic').trim(),
    }));
    case 'resources': return list(d, 60, (t, i) => ({
      type: RES_TYPES.includes(t.type) ? t.type : 'Book',
      title: str(t.title, 200, 'Resource ' + i + ' name', true).trim(), text: str(t.text, 800, 'Resource ' + i + ' description').trim(),
      title_ar: str(t.title_ar, 200, 'Resource ' + i + ' Arabic name').trim(), text_ar: str(t.text_ar, 800, 'Resource ' + i + ' Arabic description').trim(),
      link: httpsOrEmpty(t.link, 'Resource ' + i + ' link'),
    }));
  }
  throw new Bad('Unknown file');
}

// "posts/<slug>" or "site/<name>" → repo path + cleaned JSON
function resolve(path, data) {
  let m = /^posts\/([a-z0-9][a-z0-9-]{0,79})$/.exec(path || '');
  if (m) return { file: ROOT() + 'content/posts/' + m[1] + '.json', label: 'diary entry "' + m[1] + '"', clean: data === undefined ? null : cleanPost(data) };
  m = /^site\/([a-z]+)$/.exec(path || '');
  if (m && SITE_FILES.includes(m[1])) return { file: ROOT() + 'content/site/' + m[1] + '.json', label: m[1], clean: data === undefined ? null : cleanSite(m[1], data) };
  throw new Bad('That file cannot be edited here');
}

// ── routes ─────────────────────────────────────────────────────────────────
async function body(req, limit) {
  const text = await req.text();
  if (text.length > limit) throw new Bad('Too large');
  try { return JSON.parse(text || '{}'); } catch { throw new Bad('Bad request'); }
}

async function loadContent() {
  const tree = await gh(`/repos/${REPO()}/git/trees/${encodeURIComponent(BRANCH())}?recursive=1`);
  if (tree.status !== 200) return ghError(tree);
  const want = (tree.data.tree || []).filter(f => f.type === 'blob' &&
    (f.path.startsWith(ROOT() + 'content/posts/') || f.path.startsWith(ROOT() + 'content/site/')) && f.path.endsWith('.json'));
  const files = await Promise.all(want.map(async f => {
    const b = await gh(`/repos/${REPO()}/git/blobs/${f.sha}`);
    if (b.status !== 200) return null;
    try { return { path: f.path, sha: f.sha, data: JSON.parse(Buffer.from(b.data.content, 'base64').toString('utf8')) }; }
    catch { return { path: f.path, sha: f.sha, data: null, broken: true }; }
  }));
  const posts = [], site = {};
  for (const f of files.filter(Boolean)) {
    const name = f.path.split('/').pop().replace(/\.json$/, '');
    if (f.path.includes('/content/posts/') || f.path.startsWith('content/posts/')) posts.push({ slug: name, sha: f.sha, data: f.data, broken: !!f.broken });
    else site[name] = { sha: f.sha, data: f.data };
  }
  return json(200, { posts, site });
}

async function putFile(req) {
  const b = await body(req, 400000);
  const { file, label, clean } = resolve(b.path, b.data);
  const content = Buffer.from(JSON.stringify(clean, null, 2) + '\n', 'utf8').toString('base64');
  const r = await gh(`/repos/${REPO()}/contents/${file}`, {
    method: 'PUT',
    body: JSON.stringify({ message: (b.sha ? 'Editor: update ' : 'Editor: add ') + label, content, branch: BRANCH(), ...(b.sha ? { sha: String(b.sha) } : {}) }),
  });
  if (r.status !== 200 && r.status !== 201) return ghError(r);
  return json(200, { ok: true, sha: r.data.content.sha, data: clean });
}

async function deleteFile(req) {
  const b = await body(req, 5000);
  const { file, label } = resolve(b.path);
  if (!/^posts\//.test(b.path)) throw new Bad('Only diary entries can be deleted');
  const r = await gh(`/repos/${REPO()}/contents/${file}`, {
    method: 'DELETE', body: JSON.stringify({ message: 'Editor: delete ' + label, sha: String(b.sha || ''), branch: BRANCH() }),
  });
  if (r.status !== 200) return ghError(r);
  return json(200, { ok: true });
}

const IMG = { webp: [0x52, 0x49, 0x46, 0x46], jpg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47] };
async function upload(req) {
  const b = await body(req, 6_000_000);
  const bytes = Buffer.from(String(b.data || ''), 'base64');
  if (!bytes.length || bytes.length > 4_000_000) throw new Bad('Photo must be smaller than 4 MB');
  const ext = Object.keys(IMG).find(k => IMG[k].every((x, i) => bytes[i] === x));
  if (!ext) throw new Bad('Only JPG, PNG or WebP photos');
  const base = String(b.name || 'photo').toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'photo';
  const name = new Date().toISOString().slice(0, 10) + '-' + base + '-' + crypto.randomBytes(3).toString('hex') + '.' + ext;
  const r = await gh(`/repos/${REPO()}/contents/${ROOT()}assets/uploads/${name}`, {
    method: 'PUT', body: JSON.stringify({ message: 'Editor: add photo ' + name, content: bytes.toString('base64'), branch: BRANCH() }),
  });
  if (r.status !== 201 && r.status !== 200) return ghError(r);
  return json(200, { ok: true, path: '/assets/uploads/' + name });
}

// ── history & undo (every save is a GitHub commit) ─────────────────────────
async function history() {
  const r = await gh(`/repos/${REPO()}/commits?sha=${encodeURIComponent(BRANCH())}&path=${encodeURIComponent(ROOT() + 'content')}&per_page=50`);
  if (r.status !== 200) return ghError(r);
  return json(200, { items: (r.data || []).map(c => ({
    sha: c.sha, message: String(c.commit?.message || '').split('\n')[0].slice(0, 200), date: c.commit?.committer?.date || c.commit?.author?.date || '',
  })) });
}
async function fileAt(path, ref) {
  const r = await gh(`/repos/${REPO()}/contents/${path}?ref=${encodeURIComponent(ref)}`);
  if (r.status === 404) return null;
  if (r.status !== 200) throw Object.assign(new Error('gh'), { gh: r });
  return { sha: r.data.sha, content: r.data.content };
}
async function undo(req) {
  const b = await body(req, 2000);
  if (!/^[0-9a-f]{7,40}$/.test(String(b.sha || ''))) throw new Bad('Unknown save');
  const c = await gh(`/repos/${REPO()}/commits/${b.sha}`);
  if (c.status !== 200) return ghError(c);
  const parent = c.data.parents?.[0]?.sha;
  if (!parent) throw new Bad('This save cannot be undone');
  // only saves made in the editor (never website code updates, which can touch many files at once)
  if (!/^Editor: /.test(String(c.data.commit?.message || ''))) throw new Bad('Only saves made in the editor can be undone here');
  const files = (c.data.files || []).map(f => f.filename).filter(f => f.startsWith(ROOT() + 'content/') && f.endsWith('.json'));
  if (!files.length) throw new Bad('This save did not change any content');
  const label = String(c.data.commit?.message || '').split('\n')[0].replace(/^Editor: /, '').slice(0, 120);
  const done = [];
  try {
    for (const f of files) {
      const before = await fileAt(f, parent), now = await fileAt(f, BRANCH());
      if (before) {
        if (now && now.sha === before.sha) continue;
        const r = await gh(`/repos/${REPO()}/contents/${f}`, { method: 'PUT', body: JSON.stringify({
          message: 'Editor: undo "' + label + '"', content: String(before.content).replace(/\n/g, ''), branch: BRANCH(), ...(now ? { sha: now.sha } : {}) }) });
        if (r.status !== 200 && r.status !== 201) return ghError(r);
      } else if (now) {
        const r = await gh(`/repos/${REPO()}/contents/${f}`, { method: 'DELETE', body: JSON.stringify({
          message: 'Editor: undo "' + label + '"', sha: now.sha, branch: BRANCH() }) });
        if (r.status !== 200) return ghError(r);
      }
      done.push(f.split('/').pop());
    }
  } catch (e) { if (e.gh) return ghError(e.gh); throw e; }
  return json(200, { ok: true, files: done });
}

// ── visitor stats (daily totals kept by stats.mjs) ─────────────────────────
async function stats(daysParam) {
  const days = Math.min(Math.max(parseInt(daysParam, 10) || 30, 1), 365);
  const out = { days: [], total: 0, pages: {}, posts: {}, lang: {}, device: {}, ref: {} };
  const add = (o, src) => { for (const [k, v] of Object.entries(src || {})) o[k] = (o[k] || 0) + (Number(v) || 0); };
  const list = [];
  for (let i = days - 1; i >= 0; i--) list.push(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10));
  const rows = await Promise.all(list.map(d => readDay(d).catch(() => null)));
  rows.forEach((r, i) => {
    out.days.push({ day: list[i], views: r?.views || 0, reads: Object.values(r?.posts || {}).reduce((a, b) => a + b, 0) });
    if (!r) return;
    out.total += r.views || 0;
    add(out.pages, r.pages); add(out.posts, r.posts); add(out.lang, r.lang); add(out.device, r.device); add(out.ref, r.ref);
  });
  return json(200, out);
}

export default async (req, context) => {
  const route = new URL(req.url).pathname.replace(/^\/api\/admin\/?/, '');
  const ip = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';
  try {
    if (!configured()) return json(503, { error: 'The editor is not set up yet: Hadi needs to add ADMIN_USERNAME, ADMIN_PASSWORD (10+ characters) and GITHUB_TOKEN in Netlify.' });
    if (req.method !== 'GET' && !sameOrigin(req)) return json(403, { error: 'Not allowed' });

    if (route === 'login' && req.method === 'POST') {
      const wait = await lockedFor(ip);
      if (wait) return json(429, { error: `Too many wrong attempts. Try again in ${wait} minute${wait > 1 ? 's' : ''}.` });
      const b = await body(req, 2000);
      const okUser = same(String(b.username || '').trim().toLowerCase(), env('ADMIN_USERNAME').trim().toLowerCase());
      const okPass = same(String(b.password || ''), env('ADMIN_PASSWORD'));
      if (!(okUser && okPass)) {
        await noteFail(ip);
        await new Promise(r => setTimeout(r, 400));
        return json(401, { error: 'Wrong username or password.' });
      }
      await clearFails(ip);
      return json(200, { ok: true }, { 'set-cookie': cookie(makeSession(), SESSION_DAYS * 86400) });
    }
    if (route === 'logout' && req.method === 'POST') return json(200, { ok: true }, { 'set-cookie': cookie('', 0) });

    if (!validSession(req)) return json(401, { error: 'Please sign in.' });

    if (route === 'me' && req.method === 'GET') return json(200, { ok: true, user: env('ADMIN_USERNAME') });
    if (route === 'content' && req.method === 'GET') return await loadContent();
    if (route === 'file' && req.method === 'PUT') return await putFile(req);
    if (route === 'file' && req.method === 'DELETE') return await deleteFile(req);
    if (route === 'upload' && req.method === 'POST') return await upload(req);
    if (route === 'history' && req.method === 'GET') return await history();
    if (route === 'undo' && req.method === 'POST') return await undo(req);
    if (route === 'stats' && req.method === 'GET') return await stats(new URL(req.url).searchParams.get('days'));
    return json(404, { error: 'Not found' });
  } catch (e) {
    if (e instanceof Bad) return json(400, { error: e.message });
    console.error('editor error', e);
    return json(500, { error: 'Something went wrong. Try again.' });
  }
};
