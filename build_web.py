#!/usr/bin/env python3
"""Erzeugt aus woerterbuch.sqlite die drei Datendateien der Web-App.
paare.bin   eine Zeile je Uebersetzungspaar (Zeilennummer = Nummer): Haupteintrag, Bezeichnung, Deutsch, Englisch
koepfe.bin  Stichwoerter, nach Schluessel sortiert: Schluessel, Sprache, Text, Art, Haeufigkeit, Paare
innen.bin   Woerter im Inneren mehrteiliger Stichwoerter: Wort, Zeilennummern in koepfe"""
import sqlite3, gzip, sys, collections
db = sqlite3.connect(sys.argv[1]); out = sys.argv[2]
def write(name, lines):
    data = '\n'.join(lines).encode('utf-8')
    with open(f'{out}/{name}.bin', 'wb') as f: f.write(gzip.compress(data, 9, mtime=0))
    print(name, len(lines), 'Zeilen,', round(len(data)/1e6, 1), 'MB roh')
pairs = []
for i, main, label, de, en in db.execute('SELECT id,main,label,de,en FROM pair ORDER BY id'):
    assert i == len(pairs) + 1
    assert '¦' not in de + en
    pairs.append(f"{main or ''}\t{label}\t{de.replace(chr(9), '¦')}\t{en.replace(chr(9), '¦')}")
heads, pos = [], collections.defaultdict(list)
for k, l, t, kind, n, p in sorted(db.execute('SELECT key,lang,text,kind,n,pairs FROM head'), key=lambda r: (r[0].encode(), r[1], r[2])):
    pos[k].append(len(heads)); heads.append(f'{k}\t{l}\t{t}\t{kind}\t{n}\t{p}')
inner = collections.defaultdict(set)
for w, k in db.execute('SELECT word,key FROM inner_word'): inner[w].update(pos[k])
write('paare', pairs); write('koepfe', heads)
write('innen', [w + '\t' + ','.join(map(str, sorted(inner[w], key=lambda i: (len(heads[i].split(chr(9), 1)[0]), i))[:400])) for w in sorted(inner, key=lambda w: w.encode())])
