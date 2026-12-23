"""Website settings (qouwati.com/admin → Website, Chat): checked, put into the pages, and listed
for the editor.

  content/site/site.json   what Aya changed: texts, words, hidden, links, order, theme, chat
  data/site-defaults.json  everything that CAN be changed, with today's default text/link/section
                           (written on every build, so the editor always matches the live code)

Same rules as netlify/functions/admin.mjs and assets/site-config.js. Python standard library only.
"""
import html
import json
import os
import re
from html.parser import HTMLParser

COLORS = {  # setting: (label, default)
    'deep': ('Text & dark buttons', '#4a3728'), 'char': ('Headings', '#2c2416'), 'mid': ('Body text', '#7a6a58'),
    'mocha': ('Accent', '#8b6f47'), 'taupe': ('Soft accent', '#c4a882'), 'gold': ('Highlight', '#c9a96e'),
    'bg': ('Page background', '#faf8f5'), 'surface': ('Panels & cards', '#f5f0ea'), 'sand': ('Lines & tints', '#e8d5c0'),
}
FONTS = {
    'head': ['Cormorant Garamond', 'Playfair Display', 'Lora', 'Fraunces', 'DM Serif Display', 'Libre Baskerville'],
    'body': ['Jost', 'Inter', 'Nunito Sans', 'Lato', 'Work Sans', 'Poppins'],
    'ar_head': ['Noto Naskh Arabic', 'Amiri', 'El Messiri', 'Reem Kufi', 'Markazi Text'],
    'ar_body': ['IBM Plex Sans Arabic', 'Tajawal', 'Cairo', 'Almarai', 'Noto Kufi Arabic', 'Readex Pro'],
}
FEATURES = {  # name: label   (selectors live in assets/site-config.js)
    'save': 'Save (♡) buttons on tips and diary cards', 'share': 'Share buttons on diary entries',
    'react': 'Reactions (emoji) on diary entries', 'next': '"Next entry" at the end of an entry',
    'dark': 'Dark-mode button', 'lang': 'Language button (عربي / English)', 'search': 'Search button',
    'btt': 'Back-to-top button', 'install': '"Install app" banner',
}
SECTIONS = {  # home page blocks, in their original order
    'hero': 'Top of the page', 'affirmation': 'Daily affirmation', 'start': 'Start here (check-in)',
    'about': 'My DNA', 'tips': 'Tips', 'diary': 'My Diary', 'breathing': 'Breathing', 'gratitude': 'Gratitude journal',
    'testimonials': 'Instagram & newsletter', 'faq': 'Questions (FAQ)', 'contact': "Let's talk",
}
GROUPS = {  # where an element sits → group name in the editor
    'hdr': 'Top menu', 'mob': 'Phone menu', 'footer': 'Footer', 'modal': 'Diary entry window',
    'search': 'Search', 'pwa': 'Install banner', 'links': 'Links page',
}

KEY = re.compile(r'^[a-z0-9_.:-]{1,60}$', re.I)
ID = re.compile(r'^[a-z][a-z0-9-]{0,30}$')
HREF = re.compile(r'^(https://[^\s"\'<>]+|mailto:[^\s"\'<>]+|tel:[+\d\s()-]+|#[A-Za-z][\w-]*|/[\w\-./?=&#%]*)$')


def _str(v, n):
    return v.strip()[:n] if isinstance(v, str) else ''


def clean(cfg):
    """Keep only what is allowed; anything else is dropped (never breaks the build)."""
    cfg = cfg if isinstance(cfg, dict) else {}
    out = {}
    texts = {}
    for k, v in list((cfg.get('texts') or {}).items())[:500] if isinstance(cfg.get('texts'), dict) else []:
        if KEY.match(str(k)) and isinstance(v, dict):
            en, ar = _str(v.get('en'), 3000), _str(v.get('ar'), 3000)
            if en or ar:
                texts[k] = {'en': en, 'ar': ar}
    out['texts'] = texts
    words = {}
    for k, v in list((cfg.get('words') or {}).items())[:200] if isinstance(cfg.get('words'), dict) else []:
        if isinstance(k, str) and 0 < len(k) <= 300 and isinstance(v, dict):
            en, ar = _str(v.get('en'), 1000), _str(v.get('ar'), 1000)
            if en or ar:
                words[k] = {'en': en, 'ar': ar}
    out['words'] = words
    out['hidden'] = sorted({h for h in (cfg.get('hidden') or [])[:500] if isinstance(h, str) and KEY.match(h)}) \
        if isinstance(cfg.get('hidden'), list) else []
    links = {}
    for k, v in list((cfg.get('links') or {}).items())[:300] if isinstance(cfg.get('links'), dict) else []:
        v = _str(v, 500)
        if KEY.match(str(k)) and v and HREF.match(v):
            links[k] = v
    out['links'] = links
    order = []
    for i in (cfg.get('order') or [])[:30] if isinstance(cfg.get('order'), list) else []:
        if isinstance(i, str) and ID.match(i) and i in SECTIONS and i not in order:
            order.append(i)
    out['order'] = order
    theme = cfg.get('theme') if isinstance(cfg.get('theme'), dict) else {}
    colors = {k: v.lower() for k, v in (theme.get('colors') or {}).items()
              if k in COLORS and isinstance(v, str) and re.fullmatch(r'#[0-9a-fA-F]{6}', v)} if isinstance(theme.get('colors'), dict) else {}
    fonts = {k: v for k, v in (theme.get('fonts') or {}).items()
             if k in FONTS and v in FONTS[k]} if isinstance(theme.get('fonts'), dict) else {}
    out['theme'] = {'colors': colors, 'fonts': fonts}
    chat = cfg.get('chat') if isinstance(cfg.get('chat'), dict) else {}
    out['chat'] = {'enabled': chat.get('enabled') is not False,
                   'greeting': _str(chat.get('greeting'), 300), 'greeting_ar': _str(chat.get('greeting_ar'), 300)}
    return out


def inject(root, cfg):
    """Write the settings into <script id="site-config"> of each page (safe to run again and again)."""
    data = json.dumps(cfg, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    for page in ('index.html', 'links.html'):
        path = os.path.join(root, page)
        with open(path, encoding='utf-8') as f:
            s = f.read()
        new, n = re.subn(r'(<script id="site-config" type="application/json">).*?(</script>)',
                         lambda m: m.group(1) + data + m.group(2), s, count=1, flags=re.S)
        if n and new != s:
            with open(path, 'w', encoding='utf-8') as f:
                f.write(new)


# ── the list of everything that can be edited ───────────────────────────────
VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr',
        'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'use', 'stop'}


class _Scan(HTMLParser):
    def __init__(self, page):
        super().__init__(convert_charrefs=True)
        self.page, self.stack, self.items, self.cur = page, [], [], []

    def _group(self):
        if self.page == 'links':
            return 'links'
        for tag, a in reversed(self.stack):
            i, cls = a.get('id') or '', a.get('class') or ''
            if i in SECTIONS:
                return 'section:' + i
            if tag == 'header' or i == 'hdr':
                return 'hdr'
            if i == 'mob-nav' or 'mob-nav' in cls:
                return 'mob'
            if tag == 'footer':
                return 'footer'
            if i == 'blog-modal' or 'modal-ov' in cls:
                return 'modal'
            if i.startswith('search'):
                return 'search'
            if i == 'pwa-banner':
                return 'pwa'
        return 'other'

    def handle_starttag(self, tag, attrs):
        a = {k: (v or '') for k, v in attrs}
        if tag not in VOID:
            self.stack.append((tag, a))
        keys = [(k, a.get(k)) for k in ('data-i18n', 'data-i18n-html', 'data-i18n-ph', 'data-i18n-aria') if a.get(k)]
        ek = a.get('data-ek')
        if keys or ek:
            item = {'tag': tag, 'ek': ek or (keys[0][1] if keys else ''), 'key': keys[0][1] if keys else '',
                    'kind': {'data-i18n': 'text', 'data-i18n-html': 'html', 'data-i18n-ph': 'placeholder',
                             'data-i18n-aria': 'label'}[keys[0][0]] if keys else 'none',
                    'href': a.get('href') if tag == 'a' else None, 'group': self._group(), 'text': ''}
            for c in ('data-book', 'data-set-ig'):
                if c in a:
                    item['managed'] = 'booking' if c == 'data-book' else 'instagram'
            self.items.append(item)
            if tag not in VOID:
                self.cur.append((len(self.stack), item))

    def handle_endtag(self, tag):
        if self.stack and tag not in VOID:
            depth = len(self.stack)
            self.cur = [(d, it) for d, it in self.cur if d < depth]
            self.stack.pop()

    def handle_data(self, data):
        for _, it in self.cur:
            it['text'] += data


def _i18n(src):
    i = src.index('const I18={')
    j = src.index('\n};', i)
    m = re.search(r'en:(\{.*?\}),\s*\n\s*ar:(\{.*\})\s*\n?\};', src[i:j + 3], re.S)
    return json.loads(m.group(1)), json.loads(m.group(2))


def _words(src):
    out = {}
    for q in ("'", '"'):
        pat = r"\btr\(\s*%s((?:[^%s\\]|\\.)*)%s\s*,\s*%s((?:[^%s\\]|\\.)*)%s\s*\)" % ((q,) * 6)
        for en, ar in re.findall(pat, src):
            if '${' in en or '${' in ar or not re.search(r'[A-Za-z]{2}', en):
                continue
            en, ar = en.replace("\\'", "'").replace('\\"', '"'), ar.replace("\\'", "'").replace('\\"', '"')
            out.setdefault(en, ar)
    return out


def defaults(root):
    with open(os.path.join(root, 'index.html'), encoding='utf-8') as f:
        src = f.read()
    with open(os.path.join(root, 'links.html'), encoding='utf-8') as f:
        lsrc = f.read()
    en, ar = _i18n(src)
    texts = {k: {'en': en[k], 'ar': ar.get(k, ''), 'html': bool(re.search(r'data-i18n-html="%s"' % re.escape(k), src))}
             for k in en}
    sc = _Scan('home')
    sc.feed(src[src.index('<body'):])
    ls = _Scan('links')
    ls.feed(lsrc[lsrc.index('<body'):])
    for it in ls.items:  # links page texts have no Arabic
        if it['key'] and it['key'] not in texts:
            texts[it['key']] = {'en': ' '.join(it['text'].split()) if it['kind'] == 'text' else '', 'ar': None,
                                'html': it['kind'] == 'html', 'links_page': True}
    m = re.search(r'<p class="tag" data-i18n-html="lp.tag">(.*?)</p>', lsrc, re.S)
    if m:
        texts['lp.tag']['en'] = html.unescape(m.group(1).strip())
    elements, seen = [], set()
    for it in sc.items + ls.items:
        if it['kind'] in ('placeholder', 'label') and not it.get('ek'):
            pass
        uid = it['ek'] + '|' + it['group']
        if uid in seen:
            continue
        seen.add(uid)
        dynamic_href = it['ek'] in ('lp.latest', 'lp.book', 'lp.ig', 'lp.mail')
        elements.append({
            'ek': it['ek'], 'key': it['key'], 'kind': it['kind'], 'tag': it['tag'], 'group': it['group'],
            'href': it['href'], 'link': it['tag'] == 'a' and not it.get('managed') and not dynamic_href,
            'managed': it.get('managed') or ('booking' if it['ek'] == 'lp.book' else 'instagram' if it['ek'] == 'lp.ig'
                                             else 'contact' if it['ek'] == 'lp.mail' else 'latest' if it['ek'] == 'lp.latest' else None),
            'hideable': it['kind'] != 'label' and it['kind'] != 'placeholder',
            'label': ' '.join(html.unescape(re.sub(r'<[^>]+>', '', it['text'])).split())[:80],
        })
    return {
        'texts': texts, 'elements': elements, 'words': _words(src),
        'sections': [{'id': k, 'name': v} for k, v in SECTIONS.items()],
        'features': [{'id': k, 'name': v} for k, v in FEATURES.items()],
        'colors': [{'id': k, 'name': v[0], 'default': v[1]} for k, v in COLORS.items()],
        'fonts': {k: v for k, v in FONTS.items()},
        'groups': GROUPS,
    }
