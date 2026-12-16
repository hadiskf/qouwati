"""
Tiny Markdown → HTML renderer (standard library only) for Qouwati diary posts.

Supports what the editor produces: paragraphs, headings, bullet and numbered lists,
block quotes, horizontal rules, **bold**, *italic* / _italic_, ~~strike~~, `code`,
[links](https://…), hard line breaks (trailing backslash or two spaces) and backslash escapes.
Raw HTML is escaped, never passed through.
"""
import html
import re

_ESC = '\\`*_{}[]()#+-.!>~|"\''
_PH = '\x00%d\x00'


def _inline(text):
    stash = []

    def keep(fragment):
        stash.append(fragment)
        return _PH % (len(stash) - 1)

    # backslash escapes
    text = re.sub(r'\\([%s])' % re.escape(_ESC), lambda m: keep(html.escape(m.group(1))), text)
    # code spans
    text = re.sub(r'`([^`\n]+)`', lambda m: keep('<code>%s</code>' % html.escape(m.group(1))), text)

    # links [text](url "title")
    def link(m):
        label, url = m.group(1), m.group(2).strip()
        if not re.match(r'^(https?://|mailto:|tel:|/|\.{0,2}/|#)', url):
            return keep(html.escape(m.group(0)))
        ext = url.startswith('http')
        attrs = ' target="_blank" rel="noopener noreferrer"' if ext else ''
        return keep('<a href="%s"%s>' % (html.escape(url, quote=True), attrs)) + label + keep('</a>')
    text = re.sub(r'(?<!!)\[([^\]\n]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)', link, text)

    text = html.escape(text, quote=False)
    text = re.sub(r'(\*\*|__)(?=\S)(.+?)(?<=\S)\1', r'<strong>\2</strong>', text)
    text = re.sub(r'(?<![\w*])\*(?=\S)(.+?)(?<=\S)\*(?![\w*])', r'<em>\1</em>', text)
    text = re.sub(r'(?<![\w_])_(?=\S)(.+?)(?<=\S)_(?![\w_])', r'<em>\1</em>', text)
    text = re.sub(r'~~(?=\S)(.+?)(?<=\S)~~', r'<del>\1</del>', text)
    text = re.sub(r'&lt;br\s*/?&gt;', '<br>', text)
    # hard line breaks, then soft breaks become spaces
    text = re.sub(r'(?:\\| {2,})\n', '<br>', text)
    text = re.sub(r'\s*\n\s*', ' ', text)
    return re.sub(r'\x00(\d+)\x00', lambda m: stash[int(m.group(1))], text).strip()


LIST_RE = re.compile(r'^( {0,3})([-*+]|\d{1,9}[.)])\s+(.*)$')


def render(md):
    lines = md.replace('\r\n', '\n').replace('\r', '\n').split('\n')
    out, i, n = [], 0, len(lines)
    while i < n:
        line = lines[i]
        if not line.strip():
            i += 1
            continue
        m = re.match(r'^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$', line)
        if m:
            level = {1: 2, 2: 2, 3: 3}.get(len(m.group(1)), 4)     # page title is the only <h1>
            out.append('<h%d>%s</h%d>' % (level, _inline(m.group(2)), level))
            i += 1
            continue
        if re.match(r'^ {0,3}([-*_])(\s*\1){2,}\s*$', line):
            out.append('<hr>')
            i += 1
            continue
        if re.match(r'^ {0,3}>', line):
            quote = []
            while i < n and lines[i].strip() and re.match(r'^ {0,3}>', lines[i]):
                quote.append(re.sub(r'^ {0,3}> ?', '', lines[i]))
                i += 1
            out.append('<blockquote>%s</blockquote>' % render('\n'.join(quote)))
            continue
        m = LIST_RE.match(line)
        if m:
            ordered = m.group(2)[0].isdigit()
            start = int(re.sub(r'\D', '', m.group(2))) if ordered else 1
            items, cur = [], [m.group(3)]
            i += 1
            while i < n:
                nxt = lines[i]
                m2 = LIST_RE.match(nxt)
                if m2 and m2.group(2)[0].isdigit() == ordered:
                    items.append(cur)
                    cur = [m2.group(3)]
                    i += 1
                elif nxt.strip() and (nxt.startswith('  ') or nxt.startswith('\t')):
                    cur.append(nxt.strip())
                    i += 1
                elif not nxt.strip() and i + 1 < n and (LIST_RE.match(lines[i + 1]) and
                                                       LIST_RE.match(lines[i + 1]).group(2)[0].isdigit() == ordered):
                    i += 1          # blank line between items of the same list
                else:
                    break
            items.append(cur)
            tag = 'ol' if ordered else 'ul'
            start_attr = ' start="%d"' % start if ordered and start != 1 else ''
            lis = ''.join('<li>%s</li>' % _inline('\n'.join(it)) for it in items)
            out.append('<%s%s>%s</%s>' % (tag, start_attr, lis, tag))
            continue
        para = []
        while i < n and lines[i].strip() and not LIST_RE.match(lines[i]) \
                and not re.match(r'^ {0,3}(#{1,6}\s|>)', lines[i]) \
                and not re.match(r'^ {0,3}([-*_])(\s*\1){2,}\s*$', lines[i]):
            para.append(lines[i])
            i += 1
        out.append('<p>%s</p>' % _inline('\n'.join(para)))
    return '\n'.join(out)
