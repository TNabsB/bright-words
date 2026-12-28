/* Bright Words By Nabs: Suchregeln, Wörterbuch, Speicher und Abfragelogik (ohne Oberfläche) */
(function (root) {
  'use strict';

  const other = (l) => (l === 'en' ? 'de' : 'en');
  const LANG = { de: { title: 'Deutsch', adj: 'deutsche', code: 0 }, en: { title: 'Englisch', adj: 'englische', code: 1 } };

  // ---------- Textregeln (bare und key müssen zu build_db.py passen) ----------
  const PLACE = "(?:etw|jdn|jdm|jds|jd|sth|sb|so)\\.(?:['’]s)?(?:/(?:etw|jdn|jdm|jds|jd|sth|sb)\\.(?:['’]s)?)*";
  const RE_BRACKETS = /\([^)]*\)|\[[^\]]*\]|\{[^}]*\}|<[^>]*>|\/[A-Z][^/ ]*\//g;
  const RE_START = new RegExp('^(?:' + PLACE + '\\s+)+');
  const RE_END = new RegExp('(?:\\s+' + PLACE + ')+$');
  const RE_ARTICLE = /^(to|the|a|an|der|die|das|sich) (?=.)/;
  const PLACE_WORDS = new Set(['etw', 'jdn', 'jdm', 'jds', 'jd', 'sth', 'sb', 'etwas', 'jemand', 'jemanden', 'jemandem', 'jemandes', 'sich', 'something', 'somebody', 'someone']);
  const trim = (t) => t.replace(/^[ ,]+|[ ,]+$/g, '');

  /** Stichwort ohne Klammerzusätze und ohne „etw.“/„sth.“ am Rand */
  function bare(term) {
    let t = trim(term.replace(RE_BRACKETS, ' ').replace(/\s+/g, ' '));
    t = t.replace(RE_START, '').replace(RE_END, '');
    return trim(t);
  }
  const lettersOnly = (t) => t.replace(/[^\p{L}\p{N}']+/gu, ' ').trim();

  /** Suchschlüssel: klein, ohne Umlautpunkte und Satzzeichen, ohne „to“/Artikel */
  function key(text) {
    const t = text.toLowerCase().replace(/ß/g, 'ss').replace(/’/g, "'").normalize('NFD').replace(/\p{Mn}/gu, '');
    return lettersOnly(t).replace(RE_ARTICLE, '');
  }
  /** Vergleichsform einer Antwort: „gründlich“ und „gruendlich“ sind gleich */
  function strict(text) {
    const t = text.normalize('NFC').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/’/g, "'");
    const words = lettersOnly(t).replace(RE_ARTICLE, '').split(' ').filter(Boolean);
    const kept = words.filter((w) => !PLACE_WORDS.has(w));
    return (kept.length ? kept : words).join(' ');
  }
  function forms(term) {
    return [strict(bare(term)), strict(bare(term.replace(/[()]/g, '')))].filter(Boolean);
  }
  const sorted = (t) => t.split(' ').sort().join(' ');

  /** Genau ein falscher, fehlender, überzähliger oder zwei vertauschte Buchstaben */
  function oneSlip(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let i = 0, x = a.length - 1, y = b.length - 1;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    while (x >= i && y >= i && a[x] === b[y]) { x--; y--; }
    const ra = x - i + 1, rb = y - i + 1;
    if (ra <= 1 && rb <= 1) return true;
    return ra === 2 && rb === 2 && a[i] === b[i + 1] && a[i + 1] === b[i];
  }
  /** Sucht die Antwort in den Lösungen. Ein Tippfehler zählt, außer die Eingabe ist selbst ein anderes Wort. */
  function match(answer, solutions, isOtherWord) {
    const given = strict(bare(answer)), givenKey = key(bare(answer));
    if (!given) return null;
    for (const term of solutions) if (forms(term).some((f) => f === given || sorted(f) === sorted(given))) return { term, typo: false };
    for (const term of solutions) {
      if ((givenKey && key(bare(term)) === givenKey) || forms(term).some((f) => f.length >= 5 && oneSlip(f, given))) {
        return isOtherWord() ? null : { term, typo: true };
      }
    }
    return null;
  }

  // ---------- Wörterbuch: arbeitet direkt auf den Bytes der drei Dateien ----------
  const enc = new TextEncoder(), dec = new TextDecoder();

  class Table {
    constructor(bytes) {
      this.b = bytes;
      let n = 1;
      for (let i = 0; i < bytes.length; i++) if (bytes[i] === 10) n++;
      const start = new Uint32Array(n + 1);
      let k = 1;
      for (let i = 0; i < bytes.length; i++) if (bytes[i] === 10) start[k++] = i + 1;
      start[n] = bytes.length + 1;
      this.start = start;
      this.length = n;
    }
    line(i) { return dec.decode(this.b.subarray(this.start[i], this.start[i + 1] - 1)); }
    compare(i, q) {
      let p = this.start[i];
      const end = this.start[i + 1] - 1;
      for (let j = 0; j < q.length; j++, p++) {
        if (p >= end) return -1;
        const d = this.b[p] - q[j];
        if (d) return d;
      }
      return 0;
    }
    /** Zeilen [von, bis), die mit q beginnen */
    range(text) {
      const q = enc.encode(text);
      const bound = (after) => {
        let lo = 0, hi = this.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1, c = this.compare(mid, q);
          if (c < 0 || (after && c === 0)) lo = mid + 1; else hi = mid;
        }
        return lo;
      };
      return [bound(false), bound(true)];
    }
  }

  const headId = (lang, text) => lang + ':' + text;

  class WordBook {
    constructor(pairs, heads, inner) {
      this.pairs = new Table(pairs); this.heads = new Table(heads); this.inner = new Table(inner);
      this.pairCache = new Map(); this.summaries = new Map();
    }
    pair(id) {
      let p = this.pairCache.get(id);
      if (!p) {
        const f = this.pairs.line(id - 1).split('\t');
        p = { id, main: Number(f[0] || 0), label: f[1], de: f[2].split('¦'), en: f[3].split('¦') };
        if (this.pairCache.size > 5000) this.pairCache.clear();
        this.pairCache.set(id, p);
      }
      return p;
    }
    headAt(i) {
      const f = this.heads.line(i).split('\t'), lang = f[1] === '1' ? 'en' : 'de', text = f[2] || f[0];
      return { id: headId(lang, text), key: f[0], lang, text, kind: Number(f[3]), n: Number(f[4]), pairs: f[5].split(',').map(Number) };
    }
    /** Schlüssellänge, Art und Häufigkeit ohne Dekodieren */
    rank(i) {
      const b = this.heads.b;
      let p = this.heads.start[i], from = p, tab = 0, len = 0, kind = 0, n = 0;
      for (const end = this.heads.start[i + 1] - 1; p < end && tab < 5; p++) {
        if (b[p] === 9) { if (!tab) len = p - from; tab++; } else if (tab === 3) kind = b[p] - 48; else if (tab === 4) n = n * 10 + b[p] - 48;
      }
      return kind * 1e7 + Math.min(len, 999) * 1e4 - Math.min(n, 9999);
    }
    best(list, limit) {
      return list.map((i) => [this.rank(i), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, limit).map((x) => this.headAt(x[1]));
    }
    span(from, to) { const out = []; for (let i = from; i < to; i++) out.push(i); return out; }
    exact(k) { const [a, z] = this.heads.range(k + '\t'); return this.span(a, z).map((i) => this.headAt(i)).sort((x, y) => x.kind - y.kind || y.n - x.n); }
    innerLines(i) { return this.inner.line(i).split('\t')[1].split(',').map(Number); }

    search(query, limit = 40) {
      const k = key(query), typed = query.trim().toLowerCase();
      if (!k) return [];
      let found = this.exact(k);
      const same = found.filter((h) => h.text.toLowerCase() === typed);
      found = same.concat(found.filter((h) => h.text.toLowerCase() !== typed));
      if (!found.length) {
        // „verzichten“ steht nur als „auf etw. verzichten“ im Wörterbuch
        const [a, z] = this.inner.range(k + '\t');
        if (z > a) found = this.innerLines(a).slice(0, 8).map((i) => this.headAt(i));
      }
      if (k.length > 1) {
        const [a, z] = this.heads.range(k), [ea, ez] = this.heads.range(k + '\t');
        found = found.concat(this.best(this.span(a, z).filter((i) => i < ea || i >= ez), limit));
      }
      if (k.length > 2 && found.length < limit) {
        const [a, z] = this.inner.range(k), lines = new Set();
        for (let i = a; i < z && lines.size < 3000; i++) for (const x of this.innerLines(i)) lines.add(x);
        found = found.concat(this.best([...lines], limit));
      }
      const seen = new Set();
      return found.filter((h) => !seen.has(h.id) && seen.add(h.id)).slice(0, limit);
    }
    head(id) {
      const lang = id.slice(0, 2), text = id.slice(3);
      return this.exact(key(text)).find((h) => h.lang === lang && h.text === text) || null;
    }
    translations(h) {
      const out = [];
      for (const id of h.pairs) for (const t of this.pair(id)[other(h.lang)]) if (!out.includes(t)) out.push(t);
      return out;
    }
    summary(h) {
      if (!this.summaries.has(h.id)) this.summaries.set(h.id, this.translations(h).slice(0, 6).join(', '));
      return this.summaries.get(h.id);
    }
    senses(h) {
      const all = h.pairs.map((i) => this.pair(i)), mains = all.filter((p) => !p.main), ids = new Set(mains.map((p) => p.id));
      const out = mains.map((pair) => {
        const examples = [];
        for (let i = pair.id + 1; i <= this.pairs.length && this.pair(i).main === pair.id; i++) examples.push(this.pair(i));
        return { pair, examples, parent: null };
      });
      for (const pair of all) if (pair.main && !ids.has(pair.main)) out.push({ pair, examples: [], parent: this.pair(pair.main) });
      return out;
    }
    /** Steht genau diese Schreibweise als eigenes Stichwort im Wörterbuch? */
    isWord(text, lang) {
      const word = bare(text), k = key(word);
      return !!k && this.exact(k).some((h) => h.lang === lang && h.kind < 2 && strict(h.text) === strict(word));
    }
    /** Ist die Antwort über höchstens zwei Schritte mit einer Lösung sinnverwandt? */
    isRelated(answer, solutions, lang) {
      const wanted = strict(bare(answer));
      if (!wanted) return false;
      let level = new Set(solutions.map(bare));
      for (let step = 0; step < 2; step++) {
        const next = new Set();
        for (const word of level) {
          const k = key(word), spelling = strict(word);
          if (!k) continue;
          for (const h of this.exact(k)) {
            if (h.lang !== lang || h.kind !== 0 || strict(h.text) !== spelling) continue;
            if (step === 1 && h.n > 12) continue; // Allerweltswörter verbinden sonst alles
            for (const id of h.pairs) { const p = this.pair(id); if (!p.main) for (const t of p[lang]) next.add(bare(t)); }
          }
        }
        for (const t of next) if (strict(t) === wanted) return true;
        level = next;
      }
      return false;
    }
  }

  // ---------- Favoriten, Lernstand, eigene Bedeutungen ----------
  const GOAL = 3;
  const cardKey = (id, from) => id + '>' + from;
  const empty = () => ({ version: 1, favorites: [], progress: {}, own: {}, recent: [], settings: { dir: 'mixed', len: 10, accent: 'en-GB', order: 'difficult' } });

  class Store {
    /** backend: { read(): string|null, write(string) } */
    constructor(backend) {
      this.backend = backend; this.failed = false; this.data = empty();
      const raw = backend.read();
      if (raw) {
        try { this.data = Store.clean(JSON.parse(raw)); } catch (e) { if (backend.keepBroken) backend.keepBroken(raw); }
      }
    }
    static clean(d) {
      if (!d || typeof d !== 'object' || !Array.isArray(d.favorites)) throw new Error('Keine Sicherung von Bright Words');
      const base = empty();
      const favorites = d.favorites.filter((f) => f && /^(de|en):./.test(f.id)).map((f) => ({ id: String(f.id), added: String(f.added || '') }));
      return { version: 1, favorites, progress: Object.assign({}, d.progress), own: Object.assign({}, d.own), recent: (Array.isArray(d.recent) ? d.recent : []).filter((x) => typeof x === 'string'), settings: Object.assign(base.settings, d.settings) };
    }
    save() { try { this.backend.write(JSON.stringify(this.data)); this.failed = false; } catch (e) { this.failed = true; } }
    isFavorite(id) { return this.data.favorites.some((f) => f.id === id); }
    toggle(id) {
      if (this.isFavorite(id)) this.data.favorites = this.data.favorites.filter((f) => f.id !== id);
      else this.data.favorites.unshift({ id, added: new Date().toISOString() });
      this.save();
    }
    state(card) { return this.data.progress[card] || null; }
    isLearned(id) { return ['en', 'de'].every((l) => { const s = this.state(cardKey(id, l)); return !!s && s.streak >= GOAL; }); }
    isDifficult(id) { return ['en', 'de'].some((l) => { const s = this.state(cardKey(id, l)); return !!s && s.difficult; }); }
    stage(card) { const s = this.state(card); return !s ? 0 : s.difficult ? 1 : Math.min(s.streak + 1, 4); }
    record(card, right) {
      const s = Object.assign({ streak: 0, difficult: false, right: 0, wrong: 0 }, this.state(card));
      if (right) { s.streak++; s.right++; s.difficult = false; } else { s.streak = 0; s.wrong++; s.difficult = true; }
      s.last = new Date().toISOString();
      this.data.progress[card] = s;
      this.save();
    }
    restore(card, state) { if (state) this.data.progress[card] = state; else delete this.data.progress[card]; this.save(); }
    own(card) { return this.data.own[card] || []; }
    addOwn(card, text) { const t = text.trim(); if (t && !this.own(card).includes(t)) { this.data.own[card] = this.own(card).concat(t); this.save(); } }
    removeOwn(card, text) { this.data.own[card] = this.own(card).filter((x) => x !== text); this.save(); }
    remember(id) { this.data.recent = [id].concat(this.data.recent.filter((x) => x !== id)).slice(0, 12); this.save(); }
    set(name, value) { this.data.settings[name] = value; this.save(); }
    /** Ergänzt nur Fehlendes, Vorhandenes bleibt. Ergebnis: Zahl neuer Favoriten */
    merge(text) {
      const o = Store.clean(JSON.parse(text)), missing = o.favorites.filter((f) => !this.isFavorite(f.id));
      this.data.favorites = this.data.favorites.concat(missing).sort((a, b) => (a.added < b.added ? 1 : a.added > b.added ? -1 : 0));
      this.data.progress = Object.assign({}, o.progress, this.data.progress);
      for (const k of Object.keys(o.own)) this.data.own[k] = [...new Set(this.own(k).concat(o.own[k]))];
      this.save();
      return missing.length;
    }
  }

  // ---------- Eine Abfragerunde ----------
  const SHARE = { difficult: 40, started: 30, fresh: 25, learned: 5 };

  class Session {
    constructor(store, book, dir, length, random = Math.random) {
      Object.assign(this, { store, book, dir, length, random, recent: [] });
      this.restart();
    }
    restart() { Object.assign(this, { asked: 0, correct: 0, missed: [], solved: new Set() }); this.show(); }
    get remaining() { return this.card ? this.card.solutions.filter((s) => !this.found.includes(s)) : []; }
    get isExtra() { return this.found.length > 0; }
    bucket(card) { const s = this.store.state(card); return !s ? 'fresh' : s.difficult ? 'difficult' : s.streak >= GOAL ? 'learned' : 'started'; }
    show() {
      Object.assign(this, { card: null, phase: 'done', found: [], note: '', typo: false, answer: '', before: null, nearTitle: '', nearText: '' });
      const langs = this.dir === 'mixed' ? ['en', 'de'] : [this.dir];
      let pool = [];
      for (const f of this.store.data.favorites) for (const from of langs) pool.push({ key: cardKey(f.id, from), id: f.id, from });
      while (pool.length) {
        const c = this.choose(pool), card = this.make(c);
        if (card) { this.card = card; this.phase = 'ask'; this.recent = this.recent.concat(c.id).slice(-3); return; }
        pool = pool.filter((x) => x.key !== c.key);
      }
    }
    choose(pool) {
      // Richtige pausieren bis zur nächsten Runde, falsche kommen frühestens nach drei anderen wieder
      const rested = pool.filter((c) => !this.recent.includes(c.id)), last = this.recent[this.recent.length - 1];
      const usable = [rested.filter((c) => !this.solved.has(c.key)), rested, pool.filter((c) => c.id !== last), pool].find((x) => x.length);
      const groups = {};
      for (const c of usable) (groups[this.bucket(c.key)] = groups[this.bucket(c.key)] || []).push(c);
      const names = Object.keys(groups);
      let ticket = this.random() * names.reduce((s, n) => s + SHARE[n], 0), name = names[names.length - 1];
      for (const n of names) { if (ticket < SHARE[n]) { name = n; break; } ticket -= SHARE[n]; }
      return groups[name][Math.floor(this.random() * groups[name].length)];
    }
    make(c) {
      const h = this.book.head(c.id);
      if (!h) return null;
      const own = this.store.own(c.key);
      if (c.from === h.lang) return { key: c.key, id: c.id, from: c.from, prompt: h.text, hint: [], solutions: own.concat(this.book.translations(h).filter((t) => !own.includes(t))) };
      const all = h.pairs.map((i) => this.book.pair(i)), mains = all.filter((p) => !p.main), list = mains.length ? mains : all;
      const p = list[Math.floor(this.random() * list.length)], terms = p[c.from], words = terms.map(bare).filter(Boolean);
      if (!words.length) return null;
      const hint = [];
      if (words.length > 1) hint.push(words.slice(1, 4).join(', '));
      for (const t of terms) { const r = t.match(/\(.*\)/); if (r && hint.length < 3 && !hint.includes(r[0])) hint.push(r[0]); }
      if (p.label) hint.push(p.label);
      return { key: c.key, id: c.id, from: c.from, prompt: words[0], hint, solutions: own.concat(p[h.lang].filter((t) => !own.includes(t))) };
    }
    check(input) {
      if (this.phase !== 'ask') return;
      const given = input.trim(), card = this.card, target = other(card.from);
      if (!given) { this.note = 'Bitte gib eine Übersetzung ein.'; return; }
      const hit = match(given, card.solutions, () => this.book.isWord(given, target));
      if (hit) {
        if (this.found.includes(hit.term)) this.note = 'Diese Bedeutung hattest Du schon.'; else this.accept(hit.term, hit.typo);
        return;
      }
      this.answer = given;
      if (this.isOtherMeaning(given)) {
        this.nearTitle = 'Andere Bedeutung'; this.nearText = `„${given}“ ist eine andere Bedeutung von „${card.prompt}“. Hier gesucht:`; this.phase = 'near';
      } else if (this.book.isRelated(given, card.solutions, target)) {
        this.nearTitle = 'Sinnverwandt'; this.nearText = `„${given}“ steht nicht in diesem Eintrag, ist laut Wörterbuch aber verwandt mit:`; this.phase = 'near';
      } else this.reject();
    }
    isOtherMeaning(given) {
      const c = this.card;
      if (c.id.startsWith(c.from)) return false;
      const h = this.book.head(headId(c.from, c.prompt));
      return !!h && !!match(given, this.book.translations(h), () => true);
    }
    giveUp() { if (this.phase === 'ask') { this.answer = ''; this.reject(); } }
    /** Als falsch werten. Eine falsche weitere Bedeutung kostet nichts. */
    reject() {
      if (!this.isExtra) {
        this.before = this.store.state(this.card.key);
        this.store.record(this.card.key, false);
        if (!this.missed.some((m) => m.key === this.card.key)) this.missed.push(this.card);
      }
      this.phase = 'wrong';
    }
    /** Eigene Antwort gelten lassen und dauerhaft ergänzen */
    acceptOwn() {
      if (!this.answer) return;
      if (this.phase === 'wrong' && !this.isExtra) {
        this.store.restore(this.card.key, this.before);
        this.missed = this.missed.filter((m) => m.key !== this.card.key);
      }
      this.store.addOwn(this.card.key, this.answer);
      this.accept(this.answer, false);
    }
    accept(term, typo) {
      if (!this.isExtra) { this.correct++; this.solved.add(this.card.key); this.store.record(this.card.key, true); }
      this.found.push(term); this.typo = typo; this.note = ''; this.phase = 'right';
    }
    again() { this.note = ''; this.phase = 'ask'; }
    next() { this.asked++; if (this.asked >= this.length) this.phase = 'done'; else this.show(); }
  }

  const api = { bare, key, strict, match, oneSlip, other, LANG, WordBook, Store, Session, cardKey, headId };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BW = api;
})(typeof self !== 'undefined' ? self : this);
