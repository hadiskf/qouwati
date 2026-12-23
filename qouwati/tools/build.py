#!/usr/bin/env python3
"""Qouwati build – turns the files Aya edits at /admin into what the site reads.

  content/posts/*.json   one file per diary entry (English + Arabic side by side)
  content/site/*.json    tips, FAQs, affirmations, resources, settings
        │
        ▼
  data/content.json      everything the page needs, Markdown already turned into safe HTML
  sitemap.xml            every diary entry, for search engines

Runs on Netlify before each deploy (netlify.toml). Python standard library only.
Run locally:  python3 tools/build.py
"""
import json
import os
import re
import sys
import zlib
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from markdown import render as md  # noqa: E402  (safe: escapes raw HTML, only http(s)/mailto/tel links)

SITE_URL = 'https://qouwati.com'
DEFAULT_TOPICS = [{'name': 'Mental Health', 'name_ar': 'الصحة النفسية', 'art': 'ripples'}]
ART = {'ripples': 'mental', 'crescent': 'mindful', 'circles': 'self', 'leaf': 'well', 'sun': 'sun'}


def load_topics(errors):
    """The topic list Aya edits at /admin → Website → Topics."""
    try:
        items = load(os.path.join(ROOT, 'content', 'site', 'topics.json')).get('items', [])
    except Exception as e:
        errors.append(f'topics.json: {e}')
        items = []
    out, seen = [], set()
    for t in items:
        name = str(t.get('name', '')).strip()
        if name and name.lower() not in seen:
            seen.add(name.lower())
            out.append({'name': name, 'name_ar': str(t.get('name_ar', '')).strip(),
                        'art': ART.get(t.get('art'), 'sun')})
    return out or DEFAULT_TOPICS


def load(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def post_id(slug):
    """Stable number for a post (comments and reactions are stored against it)."""
    return zlib.crc32(slug.encode('utf-8')) % 900000000 + 100000000


def as_date(v):
    s = str(v or '')[:10]
    return s if re.fullmatch(r'\d{4}-\d{2}-\d{2}', s) else date.today().isoformat()


def safe_img(v):
    """Only the site's own uploads (or https) may be used as a photo."""
    v = str(v or '').strip()
    return v if re.fullmatch(r'(/assets/[\w./-]+|https://[^\s"\'<>]+)', v) else None


PHOTO_DEFAULT = {'hero': 'assets/img/bg.GIF', 'portrait': 'assets/img/about-me.jpg',
                 'share': SITE_URL + '/assets/og-image.jpg'}


def apply_photos(photos):
    """Put the photos Aya chose at /admin → Photos into the pages (tags marked data-photo="…").
    Without a photo the original path stays, and the page shows its drawn artwork instead."""
    for page in ('index.html', 'links.html'):
        path = os.path.join(ROOT, page)
        with open(path, encoding='utf-8') as f:
            html = f.read()

        def swap(m):
            tag, kind = m.group(0), m.group(1)
            value = safe_img(photos.get(kind)) or PHOTO_DEFAULT[kind]
            if kind == 'share' and value.startswith('/'):
                value = SITE_URL + value
            attr = 'content' if tag.startswith('<meta') else 'src'
            return re.sub(r'\b%s="[^"]*"' % attr, '%s="%s"' % (attr, value.replace('"', '')), tag, count=1)
        new = re.sub(r'<(?:img|meta)\b[^>]*\bdata-photo="(hero|portrait|share)"[^>]*>', swap, html)
        if new != html:
            with open(path, 'w', encoding='utf-8') as f:
                f.write(new)


import site_settings  # noqa: E402  (tools/site_settings.py)


def build():
    errors = []
    posts = []
    topics = load_topics(errors)
    art_of = {t['name']: t['art'] for t in topics}
    pdir = os.path.join(ROOT, 'content', 'posts')
    for name in sorted(os.listdir(pdir)):
        if not name.endswith('.json'):
            continue
        slug = name[:-5]
        try:
            p = load(os.path.join(pdir, name))
        except Exception as e:  # a broken file must not take the whole site down
            errors.append(f'{name}: {e}')
            continue
        if p.get('draft'):
            continue
        if not str(p.get('title', '')).strip():
            errors.append(f'{name}: missing English title')
            continue
        # a post keeps its topic even if that topic was later renamed or removed from the list
        tag = str(p.get('tag') or '').strip() or topics[0]['name']
        item = {
            'id': post_id(slug), 'slug': slug, 'tag': tag, 'art': art_of.get(tag, ''),
            'created_at': as_date(p.get('date')) + 'T00:00:00.000Z',
            'image_url': safe_img(p.get('image')),
            'title': p['title'].strip(), 'excerpt': str(p.get('excerpt', '')).strip(),
            'body': str(p.get('body', '')), 'body_html': md(str(p.get('body', ''))),
        }
        if str(p.get('title_ar', '')).strip() and str(p.get('body_ar', '')).strip():
            item.update({'title_ar': p['title_ar'].strip(), 'excerpt_ar': str(p.get('excerpt_ar', '')).strip(),
                         'body_ar': str(p['body_ar']), 'body_html_ar': md(str(p['body_ar']))})
        posts.append(item)
    posts.sort(key=lambda x: x['created_at'], reverse=True)

    site = {}
    for key in ('tips', 'faqs', 'affirmations', 'resources'):
        try:
            site[key] = load(os.path.join(ROOT, 'content', 'site', key + '.json')).get('items', [])
        except Exception as e:
            errors.append(f'{key}.json: {e}')
            site[key] = []
    try:
        settings = load(os.path.join(ROOT, 'content', 'site', 'settings.json'))
    except Exception as e:
        errors.append(f'settings.json: {e}')
        settings = {}
    if not str(settings.get('calendly_url', '')).startswith('https://'):
        settings['calendly_url'] = ''
    for r in site['resources']:
        if not str(r.get('link', '')).startswith('https://'):
            r['link'] = ''

    try:
        photos = load(os.path.join(ROOT, 'content', 'site', 'photos.json'))
    except Exception as e:
        errors.append(f'photos.json: {e}')
        photos = {}
    photos = {k: safe_img(photos.get(k)) or '' for k in ('hero', 'portrait', 'share')}
    apply_photos(photos)

    # website settings (texts, links, show/hide, order, colours, fonts, chat) → into the pages
    try:
        site_cfg = site_settings.clean(load(os.path.join(ROOT, 'content', 'site', 'site.json')))
    except FileNotFoundError:
        site_cfg = site_settings.clean({})
    except Exception as e:
        errors.append(f'site.json: {e}')
        site_cfg = site_settings.clean({})
    site_settings.inject(ROOT, site_cfg)
    with open(os.path.join(ROOT, 'data', 'site-defaults.json'), 'w', encoding='utf-8') as f:
        json.dump(site_settings.defaults(ROOT), f, ensure_ascii=False, separators=(',', ':'))

    out = {'posts': posts, 'topics': topics, 'settings': settings, 'photos': photos,
           'chat': {'enabled': site_cfg['chat']['enabled']}, **site}
    os.makedirs(os.path.join(ROOT, 'data'), exist_ok=True)
    with open(os.path.join(ROOT, 'data', 'content.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))

    urls = [f'{SITE_URL}/', f'{SITE_URL}/?lang=ar', f'{SITE_URL}/links']
    with open(os.path.join(ROOT, 'sitemap.xml'), 'w', encoding='utf-8') as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n')
        for u in urls:
            f.write(f'  <url><loc>{u}</loc></url>\n')
        f.write('</urlset>\n')

    print(f'Built {len(posts)} posts, {len(site["tips"])} tips, {len(site["faqs"])} FAQs, '
          f'{len(site["affirmations"])} affirmations, {len(site["resources"])} resources, {len(topics)} topics.')
    for name in sorted({p['tag'] for p in posts} - set(art_of)):
        print(f'  ! topic "{name}" is used by a post but is not in the Topics list (no Arabic name)')
    for e in errors:
        print('  ! skipped', e)
    return 0


if __name__ == '__main__':
    sys.exit(build())
