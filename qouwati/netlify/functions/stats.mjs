// Qouwati visitor counter – privacy-friendly page-view stats for /admin → Stats.
// Stores daily totals only: no cookies, no IP addresses, nothing that identifies a visitor.
// POST /api/hit {page:'home'|'links', post:'<slug>', lang:'en'|'ar', ref:'<domain>'}
export const config = { path: '/api/hit', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse|pingdom|uptime/i;

let store = null;
async function getStoreSafe() {
  if (store !== null) return store;
  try { const { getStore } = await import('@netlify/blobs'); store = getStore('qouwati-stats'); await store.get('ping'); }
  catch { store = false; }
  return store;
}
// fallback when Blobs is unavailable (local testing): shared with admin.mjs in the same process
const mem = (globalThis.__qouwatiStats ||= new Map());

export async function readDay(day) {
  const s = await getStoreSafe();
  if (s) { try { return (await s.get('day:' + day, { type: 'json' })) || null; } catch { return null; } }
  return mem.get(day) || null;
}
async function writeDay(day, v) {
  const s = await getStoreSafe();
  if (s) { try { await s.setJSON('day:' + day, v); return; } catch { /* fall through */ } }
  mem.set(day, v);
}
const bump = (o, k, n = 1) => { if (!k) return; o[k] = (o[k] || 0) + n; };
const cap = (o, max) => {   // keep the 200 biggest entries so a day's file stays small
  const e = Object.entries(o); if (e.length <= max) return o;
  return Object.fromEntries(e.sort((a, b) => b[1] - a[1]).slice(0, max));
};

export default async (req) => {
  const ok = () => new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const origin = req.headers.get('origin');
  if (origin) { try { if (new URL(origin).host !== new URL(req.url).host) return ok(); } catch { return ok(); } }
  if (BOT.test(req.headers.get('user-agent') || '') || req.headers.get('dnt') === '1') return ok();
  let b = {};
  try { const t = await req.text(); if (t.length > 500) return ok(); b = JSON.parse(t || '{}'); } catch { return ok(); }

  const day = new Date().toISOString().slice(0, 10);
  const d = (await readDay(day)) || { views: 0, pages: {}, posts: {}, lang: {}, device: {}, ref: {} };
  const page = b.page === 'links' ? 'links' : 'home';
  const post = typeof b.post === 'string' && SLUG.test(b.post) ? b.post : '';
  if (post) bump(d.posts, post);
  else { d.views += 1; bump(d.pages, page); }
  if (!post) {
    bump(d.lang, b.lang === 'ar' ? 'ar' : 'en');
    bump(d.device, /mobile|android|iphone|ipad/i.test(req.headers.get('user-agent') || '') ? 'phone' : 'computer');
    const ref = typeof b.ref === 'string' ? b.ref.toLowerCase().replace(/^www\./, '') : '';
    if (/^[a-z0-9.-]{3,60}$/.test(ref) && ref !== new URL(req.url).host.replace(/^www\./, '')) bump(d.ref, ref);
  }
  d.posts = cap(d.posts, 200); d.ref = cap(d.ref, 100);
  await writeDay(day, d);
  return ok();
};
