"""Builds public/es/*.html from the English pages + es.json.
Run: python3 tools/i18n/build_es.py  (after any change to public/index.html or public/policies.html)"""
import json, re, os, sys
ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
ES = json.load(open(os.path.join(os.path.dirname(__file__), 'es.json')))
ATTRS = ('alt', 'aria-label', 'title', 'placeholder', 'data-tabs', 'content')
JS = [('href="/es/" data-lang="es" hreflang="es" aria-label="Ver en español">ES<', 'href="/?en" data-lang="en" hreflang="en" aria-label="View in English">EN<'),
      ('href="/es/policies" data-lang="es" hreflang="es" aria-label="Ver en español">ES<', 'href="/policies?en" data-lang="en" hreflang="en" aria-label="View in English">EN<'),
      ("'<span><b>1</b> of '+n+'</span><span>Swipe →</span>'", "'<span><b>1</b> de '+n+'</span><span>Desliza →</span>'"),
      ("'← Swipe back':'Swipe →'", "'← Regresa':'Desliza →'"),
      ("'See an example ▾'", "'Ver un ejemplo ▾'"), ("'Hide example ▴'", "'Ocultar ejemplo ▴'"),
      ("fetch('/api/hours')", "fetch('/api/hours?lang=es')"),
      ("'img/hero-phone.mp4':'img/hero-desk.mp4'", "'/img/hero-phone.mp4':'/img/hero-desk.mp4'"),
      ("'img/hero-phone.jpg':'img/hero-desk.jpg'", "'/img/hero-phone.jpg':'/img/hero-desk.jpg'")]
missing = set()

def tr_text(seg):
    s = seg.strip()
    if not s or not re.search('[A-Za-z]{2}', s): return seg
    if s in ES: return seg.replace(s, ES[s], 1)
    missing.add(s); return seg

def tr_tag(tag):
    def rep(m):
        k, q, v = m.group(1), m.group(2), m.group(3)
        if k in ATTRS and v in ES: v = ES[v]
        elif k in ATTRS and re.search('[A-Za-z]{2}', v) and not v.startswith('http') and k != 'content': missing.add(v)
        return f'{k}={q}{v}{q}'
    return re.sub(r'([a-zA-Z-]+)=(["\'])(.*?)\2', rep, tag)

def build(src, dst, path_en, path_es):
    h = open(os.path.join(ROOT, 'public', src)).read()
    out, i, skip = [], 0, None
    for m in re.finditer(r'<[^>]+>', h):
        text = h[i:m.start()]
        out.append(text if skip else tr_text(text))
        tag = m.group(0); low = tag.lower()
        if skip and low.startswith('</' + skip): skip = None
        out.append(tag if skip else tr_tag(tag))
        if not skip and (low.startswith('<script') or low.startswith('<style')) and not low.startswith('</'):
            skip = 'script' if low.startswith('<script') else 'style'
        i = m.end()
    out.append(tr_text(h[i:]))
    h = ''.join(out)
    for a, b in JS: h = h.replace(a, b)
    h = h.replace('<html lang="en">', '<html lang="es">')
    h = re.sub(r'(src|href)="(?!/|#|https?:|sms:|tel:|mailto:|data:)([^"]+)"', r'\1="/\2"', h)
    h = re.sub(r"url\('(?!/|https?:|data:)([^']+)'\)", r"url('/\1')", h)
    h = h.replace('content="https://jchitting.com/"', 'content="https://jchitting.com/es/"')
    h = h.replace('href="/policies"', 'href="/es/policies"')
    h = h.replace('</head>', f'<link rel="alternate" hreflang="en" href="https://jchitting.com{path_en}"><link rel="alternate" hreflang="es" href="https://jchitting.com{path_es}">\n</head>', 1)
    os.makedirs(os.path.join(ROOT, 'public', 'es'), exist_ok=True)
    open(os.path.join(ROOT, 'public', 'es', dst), 'w').write(h)

build('index.html', 'index.html', '/', '/es/')
build('policies.html', 'policies.html', '/policies', '/es/policies')
if missing:
    print('Not translated (add to es.json):'); [print('  ', m) for m in sorted(missing)]
