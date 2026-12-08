#!/usr/bin/env python3
"""
Qouwati site builder – Python 3.8+, standard library only.

    python3 tools/build.py          → writes the finished site to dist/

Netlify runs this automatically after every save in the editor (/admin/).

Sources (edit these – or use the editor)          Output in dist/ (generated)
  content/posts/en/<slug>.json  English posts        index.html, pages/<slug>.html
  content/posts/ar/<slug>.json  Arabic posts         ar/index.html, ar/pages/<slug>.html
  content/moods.json            mood check-in        404.html, _headers, posts.json
  content/home.html, home.ar.html  homepage layout   sitemap.xml + robots.txt (if SITE_URL)
  content/i18n.json             interface text       + copies of assets/, css/, js/, admin/
  assets/ css/ js/ admin/       static files

A post without an Arabic file still appears on the Arabic homepage, linking to the English
page with an "In English" badge – so Aya can publish in English first.
"""
import base64
import hashlib
import html
import json
import os
import re
import shutil
import sys
import urllib.parse
import urllib.request
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import markdown  # noqa: E402  (tools/markdown.py)

# ---------------------------------------------------------------- config
SITE_URL = ''          # e.g. 'https://qouwati.com' (no trailing slash) – enables canonical, hreflang, sitemap
SITE_NAME = 'Qouwati'
INSTAGRAM = 'https://www.instagram.com/qouwati'
PHONE_TEL = '+96170861490'
WHATSAPP = 'https://wa.me/96170861490'
EMAIL = 'qouwati@outlook.com'
CALENDLY_URL = 'https://calendly.com/a-ayaabdo26/30min'   # leave empty to hide all booking buttons
TOPICS = ['Self-care', 'Anxiety', 'Coping', 'Resilience', 'Connection', 'Social media', 'Seasons', 'Awareness']
LANGS = ['en', 'ar']
TWEMOJI_CDN = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/{}.svg'
FONTS = {
    'en': 'family=DM+Sans:wght@400;500;700&amp;family=Poppins:wght@400;500;700&amp;display=swap',
    'ar': ('family=Cairo:wght@600;700&amp;family=IBM+Plex+Sans+Arabic:wght@400;500;700'
           '&amp;family=Poppins:wght@700&amp;display=swap'),
}

if CALENDLY_URL and not re.match(r'^https://calendly\.com/[\w.-]+(/[\w.-]+)?/?(\?.*)?$', CALENDLY_URL):
    sys.exit('CALENDLY_URL must look like https://calendly.com/your-name/event – got: ' + CALENDLY_URL)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')
P = lambda *a: os.path.join(ROOT, *a)
D = lambda *a: os.path.join(DIST, *a)
STATIC_DIRS = ['assets', 'css', 'js', 'admin']
e = html.escape

with open(P('content', 'i18n.json'), encoding='utf-8') as f:
    T = json.load(f)
with open(P('content', 'moods.json'), encoding='utf-8') as f:
    MOODS = json.load(f)['moods']
MOOD_IDS = [m['id'] for m in MOODS]

# ---------------------------------------------------------------- emoji → Twemoji <img>
with open(P('tools', 'twemoji-names.txt')) as f:
    TWEMOJI = set(l.strip() for l in f if l.strip())
MAXLEN = max(n.count('-') + 1 for n in TWEMOJI)
# BMP symbols that are emoji by default (Emoji_Presentation=Yes). Others (©, ™, ↔ …) stay text
# unless followed by U+FE0F.
BMP_EMOJI = set(
    [0x231A, 0x231B, 0x23F0, 0x23F3, 0x25FD, 0x25FE, 0x2614, 0x2615, 0x267F, 0x2693, 0x26A1, 0x26AA,
     0x26AB, 0x26BD, 0x26BE, 0x26C4, 0x26C5, 0x26CE, 0x26D4, 0x26EA, 0x26F2, 0x26F3, 0x26F5, 0x26FA,
     0x26FD, 0x2705, 0x270A, 0x270B, 0x2728, 0x274C, 0x274E, 0x2753, 0x2754, 0x2755, 0x2757, 0x2795,
     0x2796, 0x2797, 0x27B0, 0x27BF, 0x2B1B, 0x2B1C, 0x2B50, 0x2B55]
    + list(range(0x23E9, 0x23ED)) + list(range(0x2648, 0x2654)))
used_emoji = set()


def _code(cps):
    return '-'.join('%x' % c for c in cps)


def emojify_text(text, emoji_dir):
    out, i, cps = [], 0, [ord(c) for c in text]
    while i < len(cps):
        c = cps[i]
        if c < 0x2000 and c not in (0xA9, 0xAE):
            out.append(chr(c)); i += 1; continue
        hit = None
        for n in range(min(MAXLEN, len(cps) - i), 0, -1):
            seq = cps[i:i + n]
            name, stripped = _code(seq), _code([x for x in seq if x != 0xFE0F])
            if name in TWEMOJI:
                hit = (n, name)
            elif stripped in TWEMOJI and seq[-1] != 0x200D:
                hit = (n, stripped)
            if hit:
                single = len([x for x in seq if x != 0xFE0F]) == 1
                if single and c < 0x1F000 and c not in BMP_EMOJI and 0xFE0F not in seq:
                    hit = None          # text-style symbol like © – leave it alone
                    continue
                break
        if hit:
            n, name = hit
            if i + n < len(cps) and cps[i + n] == 0xFE0F:
                n += 1
            char = ''.join(chr(x) for x in cps[i:i + n])
            used_emoji.add(name)
            out.append('<img class="emoji" draggable="false" alt="%s" src="%s%s.svg" width="18" height="18">'
                       % (char, emoji_dir, name))
            i += n
        else:
            out.append(chr(c)); i += 1
    return ''.join(out)


def emojify_html(doc, emoji_dir):
    """Replace emoji only in text nodes of <body>, never in tags, attributes, <script> or <style>."""
    head, sep, body = doc.partition('<body')
    parts = re.split(r'(<script\b.*?</script>|<style\b.*?</style>|<[^>]+>)', body, flags=re.S)
    for k in range(0, len(parts), 2):
        parts[k] = emojify_text(parts[k], emoji_dir)
    return head + sep + ''.join(parts)


def strip_emoji(text):
    keep = [c for c in map(ord, text) if not (c >= 0x1F000 or c in BMP_EMOJI or c in (0xFE0F, 0x200D)
                                              or 0x2600 <= c <= 0x27BF)]
    return re.sub(r'\s+', ' ', ''.join(map(chr, keep))).strip()


def ensure_emoji_files():
    dest = P('assets', 'emoji')
    os.makedirs(dest, exist_ok=True)
    cache = os.environ.get('TWEMOJI_SVG_DIR')
    missing = []
    for name in sorted(used_emoji):
        target = os.path.join(dest, name + '.svg')
        if os.path.exists(target):
            continue
        if cache and os.path.exists(os.path.join(cache, name + '.svg')):
            shutil.copy(os.path.join(cache, name + '.svg'), target)
            continue
        try:
            with urllib.request.urlopen(TWEMOJI_CDN.format(name), timeout=15) as r:
                data = r.read()
            with open(target, 'wb') as f:
                f.write(data)
        except Exception:  # noqa
            missing.append(name)
    for f in os.listdir(dest):
        if f.endswith('.svg') and f[:-4] not in used_emoji:
            os.remove(os.path.join(dest, f))
    return missing


# ---------------------------------------------------------------- helpers
def image_size(path):
    """Width/height of a WebP/PNG/JPEG without third-party libraries."""
    with open(path, 'rb') as f:
        head = f.read(64 * 1024)
    if head[:4] == b'RIFF' and head[8:12] == b'WEBP':
        chunk = head[12:16]
        if chunk == b'VP8X':
            return (1 + int.from_bytes(head[24:27], 'little'), 1 + int.from_bytes(head[27:30], 'little'))
        if chunk == b'VP8 ':
            return (int.from_bytes(head[26:28], 'little') & 0x3FFF, int.from_bytes(head[28:30], 'little') & 0x3FFF)
        if chunk == b'VP8L':
            b = int.from_bytes(head[21:25], 'little')
            return ((b & 0x3FFF) + 1, ((b >> 14) & 0x3FFF) + 1)
    if head[:8] == b'\x89PNG\r\n\x1a\n':
        return (int.from_bytes(head[16:20], 'big'), int.from_bytes(head[20:24], 'big'))
    i = 2
    while head[:2] == b'\xff\xd8' and i < len(head):
        marker, size = head[i + 1], int.from_bytes(head[i + 2:i + 4], 'big')
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            return (int.from_bytes(head[i + 7:i + 9], 'big'), int.from_bytes(head[i + 5:i + 7], 'big'))
        i += 2 + size
    return (800, 600)


def fmt_date(d, lang):
    return '%d %s %d' % (d.day, T[lang]['months'][d.month - 1], d.year)


def fmt_minutes(n, lang):
    s = T[lang]
    if n == 1:
        return s['minutes_1']
    if n == 2 and 'minutes_2' in s:
        return s['minutes_2']
    if 3 <= n <= 10 and 'minutes_few' in s:
        return s['minutes_few'].format(n=n)
    return s['minutes_n'].format(n=n)


def cover_file(value, where):
    """'/assets/img/covers/x.webp' (editor) or 'x.webp' → site-root path, checked to exist."""
    rel_path = value.strip().lstrip('/')
    if '/' not in rel_path:
        rel_path = 'assets/img/covers/' + rel_path
    if not os.path.exists(P(rel_path)):
        sys.exit('%s: cover image not found: %s (file names are case-sensitive)' % (where, rel_path))
    return rel_path


def read_post(slug):
    path = P('content', 'posts', 'en', slug + '.json')
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    for req in ('title', 'date', 'cover', 'excerpt', 'body'):
        if not str(data.get(req) or '').strip():
            sys.exit('%s: "%s" is empty' % (path, req))
    tags = [t for t in data.get('tags') or [] if t]
    moods = [t for t in data.get('moods') or [] if t]
    for t in tags:
        if t not in TOPICS:
            sys.exit('%s: unknown tag "%s" – add it to TOPICS in build.py and to "tags" in i18n.json' % (path, t))
    for mo in moods:
        if mo not in MOOD_IDS:
            sys.exit('%s: unknown mood "%s" – choose from %s' % (path, mo, ', '.join(MOOD_IDS)))
    cover = cover_file(str(data['cover']), path)
    post = dict(slug=slug, url=url_slug(slug), num=int(re.sub(r'\D', '', slug) or 0), date=date.fromisoformat(str(data['date'])[:10]),
                cover=cover, cover_size=image_size(P(cover)), tags=tags, moods=moods, tr={})
    post['tr']['en'] = translation(data)
    ar_path = P('content', 'posts', 'ar', slug + '.json')
    if os.path.exists(ar_path):
        with open(ar_path, encoding='utf-8') as f:
            ar = json.load(f)
        if all(str(ar.get(k) or '').strip() for k in ('title', 'excerpt', 'body')):
            post['tr']['ar'] = translation(ar)
        else:
            print('Note: %s is incomplete (needs title, excerpt and text) – Arabic page skipped.' % ar_path)
    return post


def translation(data):
    title, excerpt, body_md = str(data['title']).strip(), str(data['excerpt']).strip(), str(data['body'])
    words = len(re.findall(r'\w+', body_md))
    return dict(title=e(title), plain_title=strip_emoji(title), excerpt=e(excerpt),
                plain_excerpt=strip_emoji(excerpt), body=markdown.render(body_md),
                minutes=max(1, round(words / 200)))


# ---------------------------------------------------------------- URLs
def home_path(lang):            # path from site root
    return 'index.html' if lang == 'en' else 'ar/index.html'


def url_slug(slug):
    """Safe file name for the page: lowercase ASCII letters, digits and dashes."""
    clean = re.sub(r'[^a-z0-9]+', '-', slug.lower()).strip('-')
    return clean or 'post'


def post_path(post, lang):
    return 'pages/%s.html' % post['url'] if lang == 'en' else 'ar/pages/%s.html' % post['url']


def rel(from_path, to_path):
    """Relative link between two site-root paths."""
    depth = from_path.count('/')
    return '../' * depth + to_path


def abs_url(path):
    if not SITE_URL:
        return ''
    return SITE_URL + '/' + ('' if path == 'index.html' else 'ar/' if path == 'ar/index.html' else path)


# ---------------------------------------------------------------- shared page parts
ICON_SUN = ('<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
            'stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2'
            'M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>')
ICON_MOON = ('<svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
             'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3'
             'a7 7 0 0 0 9.8 9.8z"/></svg>')
ICON_CAL = ('<svg class="cal" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
            'stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16.5" rx="2"/>'
            '<path d="M16 3v3M8 3v3M3 10h18"/></svg>')
THEME_BOOT_JS = ("(function(){var t;try{t=localStorage.getItem('qouwati-theme')}catch(e){}"
                 "if(t!=='dark'&&t!=='light'){t=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?"
                 "'dark':'light'}document.documentElement.setAttribute('data-theme',t)})()")
THEME_BOOT_HASH = base64.b64encode(hashlib.sha256(THEME_BOOT_JS.encode()).digest()).decode()
# frame-ancestors can't be set in a <meta> tag – X-Frame-Options in _headers covers it.
CSP = ("default-src 'self'; script-src 'self' 'sha256-%s'; style-src 'self' https://fonts.googleapis.com; "
       "font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; base-uri 'self'; "
       "form-action 'self'; object-src 'none'" % THEME_BOOT_HASH)


def book_link(lang, cls, label=None):
    if not CALENDLY_URL:
        return ''
    s = T[lang]
    return ('<a class="%s" href="%s" target="_blank" rel="noopener noreferrer" data-book>%s %s'
            '<span class="visually-hidden"> %s</span></a>' % (cls, CALENDLY_URL, ICON_CAL, label or s['book'], s['new_tab_calendly']))


def book_note(lang):
    return '<p class="book-note">%s</p>' % T[lang]['book_note']


def head(lang, page_path, title, description, extra_css='', og_image='assets/og-image.png', og_type='website',
         alternates=None):
    s = T[lang]
    base = rel(page_path, '')
    url = abs_url(page_path)
    img = (SITE_URL + '/' + og_image) if SITE_URL else base + og_image
    links = ''
    if url:
        links += '    <link rel="canonical" href="%s" />\n    <meta property="og:url" content="%s" />\n' % (url, url)
        for alt_lang, alt_path in (alternates or {}).items():
            links += '    <link rel="alternate" hreflang="%s" href="%s" />\n' % (alt_lang, abs_url(alt_path))
        if alternates and 'en' in alternates:
            links += '    <link rel="alternate" hreflang="x-default" href="%s" />\n' % abs_url(alternates['en'])
    rtl_css = '\n    <link rel="stylesheet" href="%scss/rtl.css" />' % base if s['dir'] == 'rtl' else ''
    return f'''<!DOCTYPE html>
<html lang="{lang}" dir="{s['dir']}" data-theme="light">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="{CSP}" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>{e(title)}</title>
    <meta name="description" content="{e(description)}" />
    <meta name="author" content="{e(s['author'])}" />
    <meta name="theme-color" content="#e8b8a4" />
    <meta name="google-site-verification" content="ScoGZdiXRfXrnE2HTRpOXxubERJpRBDvbpnNz0Zw63g" />
{links}    <meta property="og:type" content="{og_type}" />
    <meta property="og:site_name" content="{SITE_NAME}" />
    <meta property="og:locale" content="{s['og_locale']}" />
    <meta property="og:title" content="{e(title)}" />
    <meta property="og:description" content="{e(description)}" />
    <meta property="og:image" content="{img}" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="icon" type="image/png" href="{base}assets/aba.png" />
    <link rel="apple-touch-icon" href="{base}assets/aba.png" />
    <script>{THEME_BOOT_JS}</script>

    <!-- ICONS -->
    <link rel="stylesheet" href="{base}assets/style.css" />

    <!-- FONTS -->
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?{FONTS[lang]}" rel="stylesheet" />

    <!-- STYLES -->
    <link rel="stylesheet" href="{base}css/style.css" />{rtl_css}{extra_css}
  </head>'''


def header(lang, page_path, switch_path):
    s = T[lang]
    home = '' if page_path == home_path(lang) else rel(page_path, home_path(lang))
    items = [('#home', 'home'), ('#about', 'about'), ('#services', 'tips'), ('#breathe', 'breathe'),
             ('#blog-container', 'diary'), ('#testimonials', 'faq'), ('#contact', 'contact')]
    lis = '\n'.join('            <li><a class="title" href="%s%s">%s</a></li>' % (home, h, s['nav'][k]) for h, k in items)
    if CALENDLY_URL:
        lis += '\n            <li class="nav-book">' + book_link(lang, 'title nav-cta') + '</li>'
    other = 'ar' if lang == 'en' else 'en'
    return f'''  <body>
    <a class="skip-link" href="#main">{s['skip']}</a>
    <header id="header">
      <nav class="container" aria-label="{s['nav_label']}">
        <div>
          <a class="logo" href="{home or '#home'}" lang="en" dir="ltr">Qou<span>wati</span></a>
          <p class="powered-by"><b>{s['by']}</b></p>
        </div>

        <div class="menu" id="site-menu">
          <ul class="grid">
{lis}
          </ul>
        </div>

        <div class="nav-actions">
          <a class="lang-switch" href="{rel(page_path, switch_path)}" lang="{other}" hreflang="{other}" aria-label="{s['lang_switch_label']}"><span class="long">{s['lang_switch']}</span><span class="short" aria-hidden="true">{s['lang_switch_short']}</span></a>
          <button type="button" class="theme-toggle" aria-label="{s['theme_to_dark']}" aria-pressed="false">{ICON_SUN}{ICON_MOON}</button>
          <button type="button" class="toggle icon-menu" aria-label="{s['menu_open']}" aria-controls="site-menu" aria-expanded="false"></button>
        </div>
        <button type="button" class="toggle icon-close" aria-label="{s['menu_close']}"></button>
      </nav>
    </header>
'''


def help_dialog(lang):
    s = T[lang]
    return f'''
    <button type="button" class="help-fab" data-open-help aria-haspopup="dialog">
      <span aria-hidden="true">♡</span><span class="label-short">{s['help_short']}</span><span class="label-long">{s['help_long']}</span>
    </button>

    <dialog class="help-dialog" id="help-dialog" aria-labelledby="help-title">
      <button type="button" class="close-dialog icon-close" data-close-help aria-label="{s['close']}"></button>
      <h2 id="help-title">{s['help_title']}</h2>
      <p>{s['help_intro']}</p>
      <ul>
        <li><a href="tel:1564"><span>{s['help_embrace']}<small>{s['help_embrace_sub']}</small></span><b>1564</b></a></li>
        <li><a href="tel:140"><span>{s['help_lrc']}<small>{s['help_lrc_sub']}</small></span><b>140</b></a></li>
        <li><a href="tel:112"><span>{s['help_isf']}<small>{s['help_isf_sub']}</small></span><b>112</b></a></li>
      </ul>
      <p class="fine">{s['help_fine']}</p>
    </dialog>
'''


def footer(lang, page_path):
    s = T[lang]
    base = rel(page_path, '')
    home = '#home' if page_path == home_path(lang) else rel(page_path, home_path(lang))
    js_strings = json.dumps(s['js'], ensure_ascii=False).replace('</', '<\\/')
    return f'''
    <footer class="section">
      <div class="container grid">
        <div class="brand">
          <a class="logo logo-alt" href="{home}" lang="en" dir="ltr">Qou<span>wati</span></a>
          <p>© <span data-year>{date.today().year}</span> Qouwati · {s['footer_by']}</p>
        </div>

        <div class="social grid">
          <a href="{INSTAGRAM}" target="_blank" rel="noopener noreferrer" aria-label="{s['aria_instagram']}"><i class="icon-instagram" aria-hidden="true"></i></a>
          <a href="{WHATSAPP}" target="_blank" rel="noopener noreferrer" aria-label="{s['aria_whatsapp']}"><i class="icon-whatsapp" aria-hidden="true"></i></a>
          <a href="mailto:{EMAIL}" aria-label="{s['aria_email']}"><i class="icon-mail" aria-hidden="true"></i></a>
        </div>
      </div>
      <div class="container footer-help">
        <p>{s['footer_help']}</p>
        <small>{s['footer_small']}</small>
      </div>
{help_dialog(lang)}
      <a href="#top" class="back-to-top" aria-label="{s['back_to_top']}"><i class="icon-arrow-up" aria-hidden="true"></i></a>
    </footer>

    <script type="application/json" id="ui-strings">{js_strings}</script>
    <script src="{base}js/main.js"></script>
  </body>
</html>
'''


# ---------------------------------------------------------------- homepage pieces
def post_link(post, lang, from_path):
    """Link to the post in `lang`, falling back to English if not translated."""
    use = lang if lang in post['tr'] else 'en'
    return rel(from_path, post_path(post, use)), use


def diary_card(post, lang):
    s = T[lang]
    page = home_path(lang)
    href, use = post_link(post, lang, page)
    t = post['tr'][use]
    w, h = post['cover_size']
    tags = ''.join('<span class="tag">%s</span>' % e(s['tags'][x]) for x in post['tags'])
    badge = '' if use == lang else '<span class="tag tag-lang">%s</span>' % s['english_only']
    lang_attr = '' if use == lang else ' lang="en" dir="ltr"'
    img_base = rel(page, '')
    return f'''            <article class="blog grid" data-tags="{e('|'.join(post['tags']))}">
              <a class="cover" href="{href}" tabindex="-1" aria-hidden="true">
                <img src="{img_base}{post['cover']}" width="{w}" height="{h}" loading="lazy" decoding="async" alt="" />
              </a>
              <div class="content">
                <h3{lang_attr}>{t['title']}</h3>
                <p class="meta"><time datetime="{post['date'].isoformat()}">{fmt_date(post['date'], lang)}</time> · {fmt_minutes(t['minutes'], lang)}<br />{badge}{tags}</p>
                <p{lang_attr}>{t['excerpt']}</p>
                <a class="button" href="{href}" aria-label="{e(s['continue_label'].format(title=t['plain_title']))}">{s['continue']}</a>
              </div>
            </article>'''


def filters(posts, lang):
    s = T[lang]
    used = [t for t in TOPICS if any(t in p['tags'] for p in posts)]
    btns = ['            <button type="button" data-filter="all" aria-pressed="true">%s</button>' % s['filter_all']]
    btns += ['            <button type="button" data-filter="%s" aria-pressed="false">%s</button>' % (e(t), e(s['tags'][t])) for t in used]
    return ('          <div class="filters" role="group" aria-label="%s">\n' % s['filters_label']
            + '\n'.join(btns) + '\n          </div>')


def mood_section(posts, lang):
    s = T[lang]
    page = home_path(lang)
    img_base = rel(page, '')
    btns, panels = [], []
    for m in MOODS:
        mt = m[lang]
        btns.append(f'''            <button type="button" class="mood-btn" data-mood="{m['id']}" aria-pressed="false" aria-controls="mood-{m['id']}">
              <span class="mood-emoji" aria-hidden="true">{m['emoji']}</span><span>{mt['label']}</span>
            </button>''')
        matches = [p for p in posts if m['id'] in p['moods']][:3]
        items = []
        for p in matches:
            href, use = post_link(p, lang, page)
            t = p['tr'][use]
            la = '' if use == lang else ' lang="en" dir="ltr"'
            items.append(f'''                  <li><a href="{href}"><img src="{img_base}{p['cover']}" width="56" height="56" loading="lazy" decoding="async" alt="" /><span{la}>{t['title']}<small>{fmt_minutes(t['minutes'], lang)}</small></span></a></li>''')
        ex_label = s['mood_ex_box'] if m['exercise'] == 'box' else s['mood_ex_ground']
        book = (' ' + book_link(lang, 'link-btn', s['book'])) if CALENDLY_URL else ''
        panels.append(f'''          <div class="mood-panel" id="mood-{m['id']}" hidden>
            <p class="mood-message">{mt['message']}</p>
            <div class="mood-grid">
              <div class="mood-try">
                <h3>{s['mood_try']}</h3>
                <button type="button" class="button" data-exercise="{m['exercise']}">{ex_label}</button>
              </div>
              <div class="mood-posts">
                <h3>{s['mood_posts']}</h3>
                <ul>
{chr(10).join(items)}
                </ul>
              </div>
            </div>
            <p class="mood-footer">{s['mood_footer']} <button type="button" class="link-btn" data-open-help>{s['help_long']}</button>{book}</p>
          </div>''')
    return f'''      <section class="section" id="mood">
        <div class="container">
          <header>
            <h2 class="title">{s['mood_title']}</h2>
            <p>{s['mood_intro']}</p>
          </header>
          <div class="mood-options" role="group" aria-label="{s['mood_group']}">
{chr(10).join(btns)}
          </div>
          <p class="mood-privacy">{s['mood_privacy']}</p>
          <div class="mood-results" aria-live="polite">
{chr(10).join(panels)}
          </div>
        </div>
      </section>'''


def build_home(posts, lang):
    s = T[lang]
    page = home_path(lang)
    src = 'home.html' if lang == 'en' else 'home.%s.html' % lang
    body = open(P('content', src), encoding='utf-8').read()
    show_all = s['show_all'].format(n=len(posts))
    contact_item = ('<li>' + book_link(lang, '', s['book_item']) + '</li>') if CALENDLY_URL else ''
    body = (body.replace('{{DIARY}}', '\n'.join(diary_card(p, lang) for p in posts))
                .replace('{{FILTERS}}', filters(posts, lang))
                .replace('{{MOOD}}', mood_section(posts, lang))
                .replace('{{SHOW_ALL}}', show_all)
                .replace('Show all {{POST_COUNT}} posts', show_all)
                .replace('{{BOOK_HERO}}', book_link(lang, 'button button-outline'))
                .replace('{{BOOK_CONTACT}}', (book_link(lang, 'button') + book_note(lang)) if CALENDLY_URL else '')
                .replace('{{BOOK_CONTACT_ITEM}}', contact_item))
    left = re.findall(r'\{\{\w+\}\}', body)
    if left:
        sys.exit('%s: unknown placeholders %s' % (src, left))
    other = 'ar' if lang == 'en' else 'en'
    alternates = {l: home_path(l) for l in LANGS}
    page_html = head(lang, page, s['site_title'], s['description'], alternates=alternates)
    page_html += header(lang, page, home_path(other)) + body + footer(lang, page)
    return emojify_html(page_html, rel(page, 'assets/emoji/'))


# ---------------------------------------------------------------- post page
def book_cta(lang):
    if not CALENDLY_URL:
        return ''
    s = T[lang]
    return ('<aside class="book-cta"><h2>%s</h2><p>%s</p>%s%s</aside>'
            % (s['book_cta_title'], s['book_cta_text'], book_link(lang, 'button'), book_note(lang)))


def post_page(post, lang, older, newer):
    s = T[lang]
    t = post['tr'][lang]
    page = post_path(post, lang)
    w, h = post['cover_size']
    home = rel(page, home_path(lang))
    tags = ''.join('<a href="%s?topic=%s#blog-container">%s</a>'
                   % (home, urllib.parse.quote(x), e(s['tags'][x])) for x in post['tags'])
    nav = []
    if older:
        nav.append(f'<a class="prev" href="{rel(page, post_path(older, lang))}"><small>{s["older"]}</small>{older["tr"][lang]["title"]}</a>')
    if newer:
        nav.append(f'<a class="next" href="{rel(page, post_path(newer, lang))}"><small>{s["newer"]}</small>{newer["tr"][lang]["title"]}</a>')
    other = 'ar' if lang == 'en' else 'en'
    switch = post_path(post, other) if other in post['tr'] else home_path(other)
    alternates = {l: post_path(post, l) for l in LANGS if l in post['tr']}
    base = rel(page, '')
    out = head(lang, page, '%s – %s' % (t['plain_title'], 'Qouwati' if lang == 'en' else 'قوّتي'),
               t['plain_excerpt'].rstrip('.…') + '…',
               extra_css='\n    <link rel="stylesheet" href="%scss/post.css" />' % base,
               og_image=post['cover'], og_type='article', alternates=alternates)
    out += header(lang, page, switch)
    out += f'''
    <main id="main">
      <section class="section" id="post">
        <div class="container">
          <article class="post">
            <a class="back-link" href="{home}#blog-container">{s['back_to_diary']}</a>
            <figure class="post-cover">
              <img src="{base}{post['cover']}" width="{w}" height="{h}" alt="" decoding="async" fetchpriority="high" />
            </figure>
            <h1 class="title">{t['title']}</h1>
            <p class="post-meta"><span class="author">{s['author']}</span> · <time datetime="{post['date'].isoformat()}">{fmt_date(post['date'], lang)}</time> · {fmt_minutes(t['minutes'], lang)}</p>
            <p class="post-tags">{tags}</p>
            <div class="post-body">
{t['body']}
            </div>
            <div class="share">
              <span>{s['share']}</span>
              <a data-share-whatsapp href="https://wa.me/" target="_blank" rel="noopener noreferrer"><i class="icon-whatsapp" aria-hidden="true"></i> {s['whatsapp']}</a>
              <button type="button" data-copy-link>{s['copy_link']}</button>
              <span class="copied" role="status"></span>
            </div>
            {book_cta(lang)}
          </article>
          <nav class="post-nav" aria-label="{s['more_posts']}">
            {''.join(nav)}
          </nav>
        </div>
      </section>
    </main>
'''
    out += footer(lang, page)
    return emojify_html(out, rel(page, 'assets/emoji/'))


# ---------------------------------------------------------------- 404 + headers
def not_found_page():
    en, ar = T['en'], T['ar']
    return f'''<!DOCTYPE html>
<html lang="en" data-theme="light">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta http-equiv="Content-Security-Policy" content="{CSP}" />
    <meta name="robots" content="noindex" />
    <title>{en['not_found_title']} – Qouwati</title>
    <link rel="icon" type="image/png" href="/assets/aba.png" />
    <script>{THEME_BOOT_JS}</script>
    <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&amp;family=Poppins:wght@700&amp;family=IBM+Plex+Sans+Arabic:wght@400&amp;display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="/css/style.css" />
  </head>
  <body>
    <main id="main" class="section not-found">
      <div class="container">
        <a class="logo" href="/">Qou<span>wati</span></a>
        <h1 class="title">404 · {en['not_found_title']}</h1>
        <p>{en['not_found_text']}</p>
        <a class="button" href="/">{en['not_found_home']}</a>
        <div lang="ar" dir="rtl">
          <h2 class="title">{ar['not_found_title']}</h2>
          <p>{ar['not_found_text']}</p>
          <a class="button" href="/ar/">{ar['not_found_home']}</a>
        </div>
      </div>
    </main>
  </body>
</html>
'''


def headers_file():
    """_headers – read by both Netlify and Cloudflare Pages. (The page CSP is a <meta> tag in each page.)"""
    return '''# Generated by tools/build.py – Netlify & Cloudflare Pages read this file.
/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Strict-Transport-Security: max-age=31536000

/assets/*
  Cache-Control: public, max-age=2592000

/css/*
  Cache-Control: public, max-age=86400

/js/*
  Cache-Control: public, max-age=86400

/admin/*
  Cache-Control: no-cache
  X-Robots-Tag: noindex
'''


# ---------------------------------------------------------------- main
def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)


def main():
    src = P('content', 'posts', 'en')
    slugs = sorted(f[:-5] for f in os.listdir(src) if f.endswith('.json'))
    for f in os.listdir(P('content', 'posts', 'ar')):
        if f.endswith('.json') and f[:-5] not in slugs:
            print('Note: content/posts/ar/%s has no English version – skipped (English is required).' % f)
    posts = [read_post(s) for s in slugs]
    seen = {}
    for p in posts:                                     # two titles that clean up to the same address
        if p['url'] in seen:
            p['url'] = '%s-%s' % (p['url'], p['date'].strftime('%Y%m%d'))
        seen[p['url']] = True
    posts.sort(key=lambda p: (p['date'], -p['num']), reverse=True)        # newest first

    pages, counts = {}, {}
    for lang in LANGS:
        chrono = sorted([p for p in posts if lang in p['tr']], key=lambda p: (p['date'], p['num']))
        counts[lang] = len(chrono)
        for i, p in enumerate(chrono):
            older = chrono[i - 1] if i > 0 else None
            newer = chrono[i + 1] if i + 1 < len(chrono) else None
            pages[post_path(p, lang)] = post_page(p, lang, older, newer)
        pages[home_path(lang)] = build_home(posts, lang)
    pages['404.html'] = not_found_page()
    pages['_headers'] = headers_file()
    pages['posts.json'] = json.dumps([{'slug': p['slug'], 'date': p['date'].isoformat(), 'tags': p['tags'],
                                       'moods': p['moods'], 'languages': sorted(p['tr'])} for p in posts],
                                     ensure_ascii=False, indent=1)
    if SITE_URL:
        out = ['<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
               'xmlns:xhtml="http://www.w3.org/1999/xhtml">\n']
        entries = [({l: home_path(l) for l in LANGS}, posts[0]['date'])]
        entries += [({l: post_path(p, l) for l in LANGS if l in p['tr']}, p['date']) for p in posts]
        for alts, d in entries:
            for l, path in alts.items():
                out.append('  <url><loc>%s</loc><lastmod>%s</lastmod>' % (abs_url(path), d.isoformat()))
                for l2, p2 in alts.items():
                    out.append('<xhtml:link rel="alternate" hreflang="%s" href="%s"/>' % (l2, abs_url(p2)))
                out.append('</url>\n')
        out.append('</urlset>\n')
        pages['sitemap.xml'] = ''.join(out)
        pages['robots.txt'] = 'User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: %s/sitemap.xml\n' % SITE_URL

    missing = ensure_emoji_files()                      # into assets/emoji (kept in the repo as a cache)

    shutil.rmtree(DIST, ignore_errors=True)
    for d in STATIC_DIRS:
        if os.path.isdir(P(d)):
            shutil.copytree(P(d), D(d))
    for path, text in pages.items():
        write(D(path), text)

    untranslated = [p['slug'] for p in posts if 'ar' not in p['tr']]
    print('Built dist/: English %d posts, Arabic %d posts, %d emoji images.' % (counts['en'], counts['ar'], len(used_emoji)))
    if untranslated:
        print('Not yet in Arabic (shown with an "In English" badge on /ar/):', ', '.join(untranslated))
    if missing:
        print('WARNING – could not fetch these emoji SVGs (no internet?):', ', '.join(missing))
    if not SITE_URL:
        print('Note: SITE_URL is empty, so no canonical/hreflang URLs or sitemap.xml were written.')


if __name__ == '__main__':
    main()
