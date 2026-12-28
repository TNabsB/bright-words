#!/usr/bin/env python3
"""Erzeugt woerterbuch.sqlite aus der BEOLINGUS-Wortliste de-en.txt.
Aufruf: python3 build_db.py de-en.txt woerterbuch.sqlite"""
import re, sqlite3, sys, os, collections, unicodedata

SRC, DST = sys.argv[1], sys.argv[2]
POS = [('adj', 'Adjektiv'), ('adv', 'Adverb'), ('vt', 'Verb'), ('vi', 'Verb'), ('vr', 'Verb'), ('v', 'Verb'),
       ('m', 'Substantiv'), ('f', 'Substantiv'), ('n', 'Substantiv'), ('pl', 'Substantiv, Plural'), ('interj', 'Ausruf'),
       ('pron', 'Pronomen'), ('ppron', 'Pronomen'), ('conj', 'Konjunktion'), ('num', 'Zahlwort'), ('prp', 'Präposition')]
POS = dict(POS)
DOM = dict(zip(
 'ornith techn med chem econ geogr zool bot comp fin jur adm soc pol cook electr mil constr hist auto sport min anat agr textil phys mus math geol biol relig envir ling naut aviat psych mach telco art lit biochem phil transp pharm school arch print meteo astron stud statist photo sci myc astrol phot'.split(),
 'Vogelkunde|Technik|Medizin|Chemie|Wirtschaft|Geografie|Zoologie|Botanik|Computer|Finanzen|Recht|Verwaltung|Gesellschaft|Politik|Küche|Elektrotechnik|Militär|Bauwesen|Geschichte|Auto|Sport|Mineralogie|Anatomie|Landwirtschaft|Textil|Physik|Musik|Mathematik|Geologie|Biologie|Religion|Umwelt|Sprachwissenschaft|Schifffahrt|Luftfahrt|Psychologie|Maschinenbau|Telekommunikation|Kunst|Literatur|Biochemie|Philosophie|Verkehr|Pharmazie|Schule|Architektur|Druck|Wetter|Astronomie|Studium|Statistik|Fotografie|Wissenschaft|Pilzkunde|Astrologie|Fotografie'.split('|')))
PLACE = r"(?:etw|jdn|jdm|jds|jd|sth|sb|so)\.(?:['’]s)?(?:/(?:etw|jdn|jdm|jds|jd|sth|sb)\.(?:['’]s)?)*"

def split_top(s):
    out, depth, cur = [], 0, ''
    for ch in s:
        if ch in '({[<': depth += 1
        elif ch in ')}]>' and depth: depth -= 1
        if ch == ';' and depth == 0: out.append(cur); cur = ''
        else: cur += ch
    out.append(cur)
    return [x.strip() for x in out if x.strip()]

def display(t):
    t = re.sub(r'\{[^}]*\}', ' ', t); t = re.sub(r'<[^>]*>', ' ', t)
    t = re.sub(r'\[([^\]]*)\]', lambda m: '' if m.group(1).rstrip('.') in DOM else m.group(0), t)
    return re.sub(r'\s+', ' ', t).replace(' ,', ',').strip()

def bare(t):
    """Stichwort ohne Klammerzusaetze und ohne einleitendes etw./sth."""
    t = re.sub(r'\([^)]*\)|\[[^\]]*\]|\{[^}]*\}|<[^>]*>|/[A-Z][^/ ]*/', ' ', t)
    t = re.sub(r'\s+', ' ', t).strip(' ,')
    t = re.sub(r'^(?:' + PLACE + r'\s+)+', '', t)
    t = re.sub(r'(?:\s+' + PLACE + r')+$', '', t)
    return t.strip(' ,')

def key(t):
    t = t.lower().replace('ß', 'ss').replace('’', "'")
    t = ''.join(c for c in unicodedata.normalize('NFD', t) if unicodedata.category(c) != 'Mn')
    t = re.sub(r"[^\w' ]+", ' ', t); t = re.sub(r'\s+', ' ', t).strip()
    return re.sub(r'^(to|the|a|an|der|die|das|sich) (?=.)', '', t)

def label(de, en):
    p = re.search(r'\{([a-z]+)[^}]*\}', de)
    pos = POS.get(p.group(1), '') if p else ''
    if not pos and re.match(r'to \w', en): pos = 'Verb'
    d = []
    for m in re.findall(r'\[([^\]]*)\]', de + ' ' + en):
        x = DOM.get(m.rstrip('.'))
        if x and x not in d: d.append(x)
    return ', '.join(x for x in [pos] + d[:2] if x)

if os.path.exists(DST): os.remove(DST)
db = sqlite3.connect(DST); db.executescript('''
PRAGMA page_size=4096; PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;
CREATE TABLE pair(id INTEGER PRIMARY KEY, main INTEGER NOT NULL, label TEXT NOT NULL, de TEXT NOT NULL, en TEXT NOT NULL);
CREATE TABLE head(key TEXT NOT NULL, lang INTEGER NOT NULL, text TEXT NOT NULL, kind INTEGER NOT NULL, n INTEGER NOT NULL, pairs TEXT NOT NULL, PRIMARY KEY(key, lang, text)) WITHOUT ROWID;
CREATE TABLE inner_word(word TEXT NOT NULL, key TEXT NOT NULL, PRIMARY KEY(word, key)) WITHOUT ROWID;
CREATE TABLE info(name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;''')
SEP = '\t'
heads, pairs, info = {}, [], {}
def add(lang, term, kind, pid):
    b = bare(term); k = key(b)
    if not k or len(b) > 70: return
    words = k.split()
    if kind == 2 and (len(words) > 2 or b[-1:] in '.!?…'): return
    h = heads.get((lang, b))
    if h is None: h = heads[(lang, b)] = [k, kind, 0, []]
    h[1] = min(h[1], kind); h[2] += (kind == 0)
    if not h[3] or h[3][-1] != pid: h[3].append(pid)
pid = 0
for line in open(SRC, encoding='utf-8'):
    line = line.rstrip('\n').replace(' ⇆', '')  # Zeichen fuer trennbare Verben
    if line.startswith('#'):
        m = re.match(r'# (\w+): (.*)', line)
        if m: info[m.group(1).lower()] = m.group(2)
        elif 'Copyright' in line: info['copyright'] = line[2:]
        continue
    if ' :: ' not in line: continue
    a, b = line.split(' :: ', 1); A, B = a.split(' | '), b.split(' | '); main = pid + 1
    for i, (x, y) in enumerate(zip(A, B)):
        dt, et = split_top(x), split_top(y)
        if not dt or not et: continue
        pid += 1
        dd, ee = [d for d in map(display, dt) if d], [e for e in map(display, et) if e]
        if not dd or not ee: pid -= 1; continue
        lab = label(x, y) if i == 0 or re.search(r'\{(m|f|n)\b', x) else ''
        pairs.append((pid, 0 if pid == main else main, lab, SEP.join(dd), SEP.join(ee)))
        kind = 0 if pid == main else (1 if re.search(r'\{(m|f|n)\b', x) else 2)
        for t in dt: add(0, t, kind, pid)
        for t in et: add(1, t, kind, pid)
db.executemany('INSERT INTO pair VALUES(?,?,?,?,?)', pairs)
# Text leer lassen, wenn er dem Suchschluessel entspricht (spart Platz)
db.executemany('INSERT INTO head VALUES(?,?,?,?,?,?)', sorted((h[0], l, '' if t == h[0] else t, h[1], h[2], ','.join(map(str, h[3]))) for (l, t), h in heads.items()))
STOP = set('to the a an of in on at for with and or be is by as it der die das ein eine in im am an auf zu und oder mit von für etw jdn jdm jds sth sb sich sein haben'.split())
inner = set()
for (l, t), h in heads.items():
    if h[1] == 2: continue
    for w in h[0].split()[1:]:
        if len(w) > 2 and w not in STOP: inner.add((w, h[0]))
db.executemany('INSERT INTO inner_word VALUES(?,?)', sorted(inner))
db.executemany('INSERT INTO info VALUES(?,?)', list(info.items()) + [('pairs', str(len(pairs))), ('mainpairs', str(sum(1 for p in pairs if p[1] == 0)))])
db.commit(); db.execute('ANALYZE'); db.commit(); db.execute('VACUUM'); db.close()
print(len(pairs), 'Paare,', len(heads), 'Stichwoerter,', len(inner), 'Innenwoerter,', os.path.getsize(DST) // 1_000_000, 'MB', info)
