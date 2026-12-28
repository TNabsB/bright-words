/* Bright Words By Nabs: Oberfläche */
(function () {
  'use strict';
  const { LANG, other, bare, cardKey, WordBook, Store, Session } = BW;
  const DATA_VERSION = '2026-12-18';
  const FILES = [['paare', 9409098], ['koepfe', 9278203], ['innen', 1421958]];
  const app = document.getElementById('app');
  const KEY = 'bright-words';
  const TEST = document.documentElement.hasAttribute('data-test'); // Testversion: ohne Sicherung und Installationshinweis

  const memory = { text: null };
  const store = new Store({
    read() { try { return localStorage.getItem(KEY); } catch (e) { return memory.text; } },
    write(text) { memory.text = text; localStorage.setItem(KEY, text); },
    keepBroken(text) { try { localStorage.setItem(KEY + '-defekt', text); } catch (e) { /* ohne Speicher nicht möglich */ } }
  });
  let book = null, quiz = null;
  const ui = { tab: 'search', q: '', entry: null, all: new Set(), filter: 'train', sheet: false, message: '', scroll: {} };

  // ---------- Hilfen ----------
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const svg = (d, size = 24, fill = 'none') => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const I = {
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.4 15.4 20.5 20.5',
    star: 'M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8z',
    train: 'M4 8.5h12.5v11H4zM7.5 8.5v-4H20v11h-3.5M7.5 14l2 2 3.5-3.8',
    back: 'M14.5 5 8 12l6.5 7', speak: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
    gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4', share: 'M12 15V3.5M8 7l4-3.5L16 7M7 10.5H5.5v10h13v-10H17', minus: 'M5 12h14', cross: 'M8.5 8.5l7 7M15.5 8.5l-7 7'
  };
  const btn = (act, text, kind = '', value = '') => `<button class="btn ${kind}" data-a="${act}" data-v="${esc(value)}">${text}</button>`;
  // Eingabefeld mit Kreuzchen zum Leeren; sichtbar nur, solange etwas im Feld steht (style.css)
  const clearable = (input, id) => `<div class="clearable">${input}<button type="button" class="clear" data-a="clear" data-v="${id}" aria-label="Eingabe löschen"><span>${svg(I.cross, 22)}</span></button></div>`;
  const starIcon = (id) => svg(I.star, 25, store.isFavorite(id) ? 'currentColor' : 'none');
  const bar = (card) => {
    const n = store.stage(card), s = store.state(card);
    return `<span class="bar" role="img" aria-label="${n ? 'Stufe ' + n + ' von 4' : 'Noch nicht abgefragt'}">${[1, 2, 3, 4].map((i) => `<i class="${i <= n ? (s.difficult ? 'red' : 'on') : ''}"></i>`).join('')}</span>`;
  };
  function speak(text, lang) {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(bare(text));
    u.lang = lang === 'de' ? 'de-DE' : store.data.settings.accent;
    const voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === u.lang);
    if (voice) u.voice = voice;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  // ---------- Ansichten ----------
  function draw() {
    const page = app.querySelector('.page');
    if (page && page.dataset.k) ui.scroll[page.dataset.k] = page.scrollTop;
    if (quiz) app.innerHTML = quizView();
    else if (ui.sheet) app.innerHTML = settingsView();
    else if (ui.entry) app.innerHTML = entryView(ui.entry) + tabs();
    else app.innerHTML = { search: searchView, favs: favsView, train: trainView }[ui.tab]() + tabs();
    const now = app.querySelector('.page');
    if (now && now.dataset.k) now.scrollTop = ui.scroll[now.dataset.k] || 0;
  }
  const tabs = () => `<nav class="tabs" aria-label="Bereiche">${[['search', 'Nachschlagen'], ['favs', 'Favoriten'], ['train', 'Trainieren']].map(([k, n]) => `<button data-a="tab" data-v="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}>${svg(k === 'favs' ? I.star : I[k], 25)}${n}</button>`).join('')}</nav>`;

  function searchView() {
    return `<main class="page" data-k="search"><h1 class="title">Bright Words <small>By Nabs</small></h1>
      ${clearable(`<input class="field" id="q" type="search" enterkeyhint="search" aria-label="Wort nachschlagen" placeholder="Englisch oder Deutsch" value="${esc(ui.q)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">`, 'q')}
      <div id="hits" class="stack">${hits()}</div></main>`;
  }
  function hits() {
    const q = ui.q.trim(), list = q ? book.search(q) : store.data.recent.map((id) => book.head(id)).filter(Boolean);
    if (!list.length) return `<p class="muted">${q ? 'Kein Eintrag gefunden.' : 'Tippe auf den Stern neben einem Wort, um es in den Trainer aufzunehmen.'}</p>`;
    return `<h2 class="cap">${q ? 'Treffer' : 'Zuletzt nachgeschlagen'}</h2><div class="card list">${list.map((h) => `<div class="line"><button class="row" data-a="open" data-v="${esc(h.id)}"><b lang="${h.lang}">${esc(h.text)}</b><span class="sub">${esc(book.summary(h))}</span></button>
      <button class="icon" data-a="star" data-v="${esc(h.id)}" aria-pressed="${store.isFavorite(h.id)}" aria-label="${esc(h.text)} als Favorit">${starIcon(h.id)}</button></div>`).join('')}</div>`;
  }

  function entryView(id) {
    const h = book.head(id), fav = store.isFavorite(id), card = cardKey(id, h.lang), o = other(h.lang);
    const senses = book.senses(h).map((s) => {
      const also = s.pair[h.lang].filter((t) => bare(t) !== h.text), open = ui.all.has(s.pair.id), ex = open ? s.examples : s.examples.slice(0, 2);
      return `<section class="card pad">${s.pair.label ? `<span class="sub">${esc(s.pair.label)}</span>` : ''}<span class="big" lang="${o}">${esc(s.pair[o].join(', '))}</span>
        ${also.length ? `<span class="sub">Ebenso: ${esc(also.join(', '))}</span>` : ''}
        ${s.parent ? `<div class="rule sub">Gehört zu: <span lang="${h.lang}">${esc(s.parent[h.lang].join(', '))}</span><br>${esc(s.parent[o].join(', '))}</div>` : ''}
        ${ex.length ? `<div class="rule stack">${ex.map((p) => `<div class="tight" style="font-size:15px"><span lang="${h.lang}">${esc(p[h.lang].join('; '))}</span><span class="muted" lang="${o}">${esc(p[o].join('; '))}</span></div>`).join('')}</div>` : ''}
        ${s.examples.length > 2 ? `<button class="link" style="font-size:15px" data-a="all" data-v="${s.pair.id}">${open ? 'Weniger zeigen' : 'Alle ' + s.examples.length + ' Formen und Wendungen'}</button>` : ''}</section>`;
    }).join('');
    const own = !fav ? '' : `<section class="card pad sand"><span class="sub">Von Dir ergänzt</span>${store.own(card).map((t) => `<div class="between"><span class="big">${esc(t)}</span><button class="icon warn" data-a="unown" data-v="${esc(t)}" aria-label="${esc(t)} löschen">${svg(I.minus)}</button></div>`).join('')}
      <form data-f="own" style="display:flex;gap:8px"><input class="field small" name="t" aria-label="Weitere Bedeutung" placeholder="Weitere Bedeutung" autocomplete="off" autocapitalize="off"><button class="link" style="padding:0 6px">Ergänzen</button></form></section>`;
    return `<main class="page" data-k="entry ${esc(id)}"><div class="between"><button class="link" data-a="back">${svg(I.back, 20)}Zurück</button><button class="icon" data-a="speak" data-v="${esc(id)}" aria-label="Vorlesen">${svg(I.speak, 26)}</button></div>
      <div class="tight"><span class="cap">${LANG[h.lang].title}</span><h1 class="word ${h.text.length > 16 ? 'long' : ''}" lang="${h.lang}">${esc(h.text)}</h1></div>
      <button class="btn ${fav ? 'accent' : ''}" data-a="star" data-v="${esc(id)}" aria-pressed="${fav}">${starIcon(id)}${fav ? 'In Deinen Favoriten' : 'Als Favorit merken'}</button>${own}${senses}</main>`;
  }

  function favsView() {
    const all = store.data.favorites.map((f) => f.id), done = all.filter((id) => store.isLearned(id)), train = all.filter((id) => !store.isLearned(id));
    let list = ui.filter === 'train' ? train : done;
    const order = store.data.settings.order;
    if (order === 'alphabet') list = list.slice().sort((a, b) => a.slice(3).localeCompare(b.slice(3), 'de'));
    if (order === 'difficult') list = list.filter((id) => store.isDifficult(id)).concat(list.filter((id) => !store.isDifficult(id)));
    const note = ui.filter === 'train' ? (list.length ? 'Je voller der Balken, desto seltener wird das Wort gefragt.' : 'Tippe beim Nachschlagen auf den Stern, um hier Wörter zu sammeln.')
      : (list.length ? 'Gelernte Wörter kommen nur noch selten zur Auffrischung.' : 'Ein Wort gilt als gelernt, wenn beide Balken voll sind.');
    return `<main class="page" data-k="favs"><div class="between"><h1 class="title">Favoriten</h1><button class="icon" data-a="sheet" aria-label="Sicherung und Einstellungen">${svg(I.gear, 26)}</button></div>
      <div class="segment"><button data-a="filter" data-v="train" aria-pressed="${ui.filter === 'train'}">Im Training (${train.length})</button><button data-a="filter" data-v="done" aria-pressed="${ui.filter === 'done'}">Gelernt (${done.length})</button></div>
      ${list.length ? `<div class="stack"><div class="between"><select class="pick" id="order" aria-label="Sortierung">${[['difficult', 'Schwierige zuerst'], ['newest', 'Neueste zuerst'], ['alphabet', 'Alphabetisch']].map(([k, n]) => `<option value="${k}" ${k === order ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="bars cap" aria-hidden="true"><span style="width:53px">E – D</span><span style="width:53px">D – E</span></span></div>
      <div class="card list">${list.map((id) => { const h = book.head(id); return `<button class="line" style="width:100%" data-a="${h ? 'open' : 'star'}" data-v="${esc(id)}"><span class="row"><b>${esc(id.slice(3))}</b><span class="sub">${h ? esc(book.summary(h)) : 'Nicht mehr im Wörterbuch, zum Entfernen antippen'}</span></span><span class="bars">${bar(cardKey(id, 'en'))}${bar(cardKey(id, 'de'))}</span></button>`; }).join('')}</div></div>` : ''}
      <p class="sub">${note}</p></main>`;
  }

  function trainView() {
    const s = store.data.settings, n = store.data.favorites.length;
    return `<main class="page" data-k="train"><h1 class="title">Trainieren</h1>
      <div class="stack"><h2 class="cap">Abfragerichtung</h2><div class="choices">${[['mixed', 'Gemischt'], ['en', 'Englisch – Deutsch'], ['de', 'Deutsch – Englisch']].map(([k, t]) => `<button class="choice" data-a="dir" data-v="${k}" aria-pressed="${s.dir === k}">${t}</button>`).join('')}</div></div>
      <div class="stack"><h2 class="cap">Wörter pro Runde</h2><div class="three">${[5, 10, 20].map((k) => `<button class="choice" data-a="len" data-v="${k}" aria-pressed="${s.len === k}">${k}</button>`).join('')}</div></div>
      <button class="btn" data-a="start" ${n ? '' : 'disabled'}>Runde starten</button>
      <p class="muted">${!n ? 'Merke Dir zuerst beim Nachschlagen ein paar Wörter als Favoriten.' : n === 1 ? 'Abgefragt wird Dein Favorit.' : 'Abgefragt werden Deine ' + n + ' Favoriten.'}</p></main>`;
  }

  function quizView() {
    const s = quiz;
    if (s.phase === 'done') {
      return `<main class="page quiz"><div class="tight" style="gap:8px"><h1 class="title">Runde beendet</h1><p class="big">${s.correct} von ${s.asked} richtig</p></div>
        ${s.missed.length ? `<section class="card pad" style="gap:12px"><h2 class="cap">Diese Wörter kommen häufiger wieder</h2>${s.missed.map((c) => `<div class="tight"><b class="warn" style="font-size:19px">${esc(c.prompt)}</b><span class="sub">${esc(c.solutions.slice(0, 4).join(', '))}</span></div>`).join('')}</section>` : ''}</main>
        <div class="foot">${btn('restart', 'Noch eine Runde')}${btn('quit', 'Fertig', 'quiet')}</div>`;
    }
    const c = s.card, adj = LANG[other(c.from)].adj;
    const few = (list) => esc(list.slice(0, 8).join(', ')) + (list.length > 8 ? ' …' : '');
    let body = '', foot = '';
    if (s.phase === 'ask') {
      body = `<form data-f="answer" id="answer" class="stack"><label for="a" class="muted">${s.isExtra ? 'Noch eine ' + adj + ' Bedeutung' : 'Eine ' + adj + ' Bedeutung genügt'}</label>
        ${clearable(`<input class="field" id="a" name="t" lang="${other(c.from)}" placeholder=" " enterkeyhint="done" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">`, 'a')}
        <p class="warn" id="note" role="status">${esc(s.note)}</p>
        <div class="two"><button type="button" class="btn quiet" data-a="giveup">Weiß ich nicht</button><button class="btn">Prüfen</button></div></form>`;
    } else if (s.phase === 'right') {
      body = `<div class="tight" role="status"><h2 class="verdict">Richtig</h2><p class="muted">${s.typo ? 'Kleiner Tippfehler, zählt trotzdem. ' : ''}${s.remaining.length ? 'Dieses Wort kommt künftig seltener.' : 'Du hast alle Bedeutungen genannt.'}</p></div>`;
      foot = (s.remaining.length ? `<p class="big">Möchtest Du noch eine weitere Bedeutung nennen?</p>${btn('again', 'Ja, noch eine', 'accent')}` : '') + btn('next', 'Nächstes Wort');
    } else if (s.phase === 'near') {
      body = `<div class="tight" role="status"><h2 class="verdict">${s.nearTitle}</h2><p class="muted">${esc(s.nearText)}</p></div><div class="card pad"><span class="big">${few(c.solutions)}</span></div>`;
      foot = `<p class="big">Soll Deine Antwort zählen?</p>${btn('own', 'Ja, dauerhaft ergänzen', 'accent')}<div class="two">${btn('again', 'Neuer Versuch', 'quiet')}${btn('reject', 'Nein, falsch')}</div>`;
    } else {
      body = `<div class="tight" role="status"><h2 class="verdict warn">${s.isExtra ? 'Steht nicht im Eintrag' : s.answer ? 'Leider nicht richtig' : 'Kein Problem'}</h2><p class="muted">${s.isExtra ? 'Deine erste Antwort bleibt als richtig gewertet.' : (s.answer ? 'Deine Antwort: ' + esc(s.answer) + '. ' : '') + 'Dieses Wort kommt bald wieder.'}</p></div>
        <div class="card pad"><span class="cap">${s.isExtra ? 'Weitere Bedeutungen' : 'Im Wörterbuch steht'}</span><span class="big">${few(s.remaining)}</span></div>`;
      foot = (s.answer ? btn('own', 'Meine Antwort zählt auch', 'quiet') : '') + btn('next', 'Nächstes Wort');
    }
    return `<main class="page quiz"><div class="stack"><div class="between"><button class="link" data-a="quit">Beenden</button><span class="muted">Wort ${s.asked + 1} von ${s.length}</span></div><div class="progress"><div style="width:${s.asked / s.length * 100}%"></div></div></div>
      <div class="tight"><div class="between"><span class="cap">${LANG[c.from].title}</span><button class="icon" data-a="say" aria-label="Vorlesen">${svg(I.speak, 26)}</button></div><h1 class="word ${c.prompt.length > 16 ? 'long' : ''}" lang="${c.from}">${esc(c.prompt)}</h1>${c.hint.map((t) => `<span class="sub">${esc(t)}</span>`).join('')}</div>
      ${s.found.length ? `<div class="chips">${s.found.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}${body}</main>${foot ? `<div class="foot">${foot}</div>` : ''}`;
  }

  function settingsView() {
    const a = store.data.settings.accent;
    return `<main class="page" data-k="sheet"><div class="between"><h1 class="title">Einstellungen</h1><button class="link" data-a="back">Fertig</button></div>
      ${TEST ? '<p class="muted">Dies ist eine Testversion. Favoriten, die Du hier sammelst, sind nicht dauerhaft gesichert.</p>' : `<section class="stack"><h2 class="cap">Sicherung</h2>${btn('export', svg(I.share) + 'Sicherung speichern')}<label class="btn quiet" for="file">Sicherung einlesen</label><input id="file" type="file" accept=".json,.txt,application/json,text/plain" style="position:absolute;opacity:0;pointer-events:none;width:1px;height:1px">
      <p class="${store.failed ? 'warn' : 'muted'}" role="status">${store.failed ? 'Die letzten Änderungen konnten nicht gespeichert werden. Bitte sichere jetzt Deine Daten.' : esc(ui.message)}</p>
      <p class="sub">Favoriten, Lernstand und eigene Bedeutungen liegen nur auf diesem iPhone. Sichere sie ab und zu, zum Beispiel in iCloud Drive. Beim Einlesen wird nur Fehlendes ergänzt.</p></section>`}
      <section class="stack"><h2 class="cap">Englische Aussprache</h2><div class="segment"><button data-a="accent" data-v="en-GB" aria-pressed="${a === 'en-GB'}">Britisch</button><button data-a="accent" data-v="en-US" aria-pressed="${a === 'en-US'}">Amerikanisch</button></div></section>
      <section class="stack"><h2 class="cap">Wörterbuch</h2><p class="sub">BEOLINGUS / Ding, Stand ${DATA_VERSION.split('-').reverse().join('.')}<br>Copyright (c) Frank Richter, TU Chemnitz, 1995 – 2026<br>GNU General Public License, Version 2 oder neuer</p></section></main>`;
  }

  // ---------- Bedienung ----------
  const focusAnswer = () => { const a = document.getElementById('a'); if (a) a.focus({ preventScroll: true }); };
  function show(change) { change(); draw(); }
  const act = {
    tab(v) { if (ui.entry) history.back(); show(() => { ui.tab = v; ui.entry = null; }); },
    open(v) { store.remember(v); history.pushState({ entry: v }, ''); show(() => { ui.entry = v; ui.all.clear(); ui.scroll['entry ' + v] = 0; }); },
    back() { history.back(); },
    clear(v) {
      const f = document.getElementById(v);
      f.value = '';
      f.dispatchEvent(new Event('input', { bubbles: true }));
      f.focus({ preventScroll: true });
    },
    star(v) { store.toggle(v); if (ui.tab === 'search' && !ui.entry) document.getElementById('hits').innerHTML = hits(); else draw(); },
    all(v) { const id = Number(v); show(() => (ui.all.has(id) ? ui.all.delete(id) : ui.all.add(id))); },
    speak(v) { speak(v.slice(3), v.slice(0, 2)); },
    unown(v) { store.removeOwn(cardKey(ui.entry, ui.entry.slice(0, 2)), v); draw(); },
    filter(v) { show(() => { ui.filter = v; ui.scroll.favs = 0; }); },
    sheet() { history.pushState({ sheet: 1 }, ''); show(() => { ui.sheet = true; ui.message = ''; }); },
    dir(v) { store.set('dir', v); draw(); },
    len(v) { store.set('len', Number(v)); draw(); },
    accent(v) { store.set('accent', v); draw(); speak('bright words', 'en'); },
    start() { quiz = new Session(store, book, store.data.settings.dir, store.data.settings.len); draw(); focusAnswer(); },
    restart() { quiz.restart(); draw(); focusAnswer(); },
    quit() { quiz = null; draw(); },
    giveup() { quiz.giveUp(); draw(); },
    again() { quiz.again(); draw(); focusAnswer(); },
    own() { quiz.acceptOwn(); draw(); },
    reject() { quiz.reject(); draw(); },
    next() { quiz.next(); draw(); focusAnswer(); },
    say() { speak(quiz.card.prompt, quiz.card.from); },
    export: exportData, retry: load, here() { sessionStorage.setItem('bw-hier', '1'); boot(); }
  };
  app.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (b && !b.disabled) act[b.dataset.a](b.dataset.v);
  });
  app.addEventListener('input', (e) => {
    if (e.target.id === 'q') { ui.q = e.target.value; document.getElementById('hits').innerHTML = hits(); app.querySelector('.page').scrollTop = 0; }
  });
  app.addEventListener('change', (e) => {
    if (e.target.id === 'order') { store.set('order', e.target.value); draw(); }
    if (e.target.id === 'file' && e.target.files[0]) importData(e.target.files[0]);
  });
  app.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = e.target.elements.t ? e.target.elements.t.value : '';
    if (e.target.dataset.f === 'own') { store.addOwn(cardKey(ui.entry, ui.entry.slice(0, 2)), text); draw(); }
    if (e.target.dataset.f === 'answer') {
      quiz.check(text);
      if (quiz.phase === 'ask') { document.getElementById('note').textContent = quiz.note; e.target.elements.t.value = ''; focusAnswer(); } else draw();
    }
  });
  app.addEventListener('keydown', (e) => { if (e.target.id === 'q' && e.key === 'Enter') e.target.blur(); });
  window.addEventListener('popstate', () => { if (book && (ui.entry || ui.sheet)) show(() => { ui.entry = null; ui.sheet = false; }); });

  async function exportData() {
    const name = 'BrightWords-Sicherung-' + new Date().toISOString().slice(0, 10), text = JSON.stringify(store.data, null, 1);
    const files = [new File([text], name + '.json', { type: 'application/json' }), new File([text], name + '.txt', { type: 'text/plain' })];
    const file = navigator.canShare && files.find((f) => navigator.canShare({ files: [f] }));
    if (file && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(files[0]); a.download = files[0].name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  async function importData(file) {
    try { const n = store.merge(await file.text()); ui.message = n === 1 ? 'Ein Favorit wurde ergänzt.' : n + ' Favoriten wurden ergänzt.'; } catch (e) { ui.message = 'Diese Datei ist keine Sicherung von Bright Words.'; }
    draw();
  }

  // ---------- Wörterbuch laden ----------
  const splash = (inner) => { app.innerHTML = `<main class="start"><img src="symbol-192.png" alt=""><h1 class="title">Bright Words <small>By Nabs</small></h1>${inner}</main>`; };

  // Zwischenspeicher für das Wörterbuch; fehlt er, läuft die App nur mit Internet
  async function openBox() { try { return await caches.open('bw-daten-' + DATA_VERSION); } catch (e) { return null; } }
  async function fetchFile(name, size, progress) {
    const url = `${name}.bin?v=${DATA_VERSION}`, box = await openBox();
    const known = box && await box.match(url);
    if (known) { progress(size); return new Uint8Array(await known.arrayBuffer()); }
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const reader = res.body.getReader(), parts = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); total += value.length; progress(value.length);
    }
    const all = new Uint8Array(total);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    if (box) try { await box.put(url, new Response(all)); } catch (e) { /* zu wenig Platz: läuft dann nur mit Internet */ }
    return all;
  }
  async function unpack(bytes) {
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes; // Server hat schon entpackt
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }
  async function load() {
    const total = FILES.reduce((s, f) => s + f[1], 0);
    let got = 0, first = true;
    try {
      const box = await openBox();
      first = !box || !(await box.match(`${FILES[0][0]}.bin?v=${DATA_VERSION}`));
    } catch (e) { /* ohne Zwischenspeicher weiter */ }
    splash(first ? '<p class="muted">Das Wörterbuch wird einmalig geladen (20 MB). Danach brauchst Du kein Internet mehr.</p><div class="progress"><div id="p" style="width:0"></div></div>' : '<p class="muted">Wörterbuch wird geöffnet …</p>');
    const progress = (n) => { got += n; const p = document.getElementById('p'); if (p) p.style.width = Math.min(100, got / total * 100) + '%'; };
    try {
      const raw = await Promise.all(FILES.map(async ([name, size]) => unpack(await fetchFile(name, size, progress))));
      book = new WordBook(...raw);
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      if (await openBox()) caches.keys().then((names) => names.filter((n) => n.startsWith('bw-daten-') && n !== 'bw-daten-' + DATA_VERSION).forEach((n) => caches.delete(n))).catch(() => {});
      draw();
    } catch (e) {
      splash(`<p class="warn">Das Wörterbuch konnte nicht geladen werden. Bitte prüfe Deine Internetverbindung.</p>${btn('retry', 'Erneut versuchen')}`);
    }
  }

  function boot() {
    const home = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    let here = false;
    try { here = sessionStorage.getItem('bw-hier') === '1'; } catch (e) { /* egal */ }
    if (/iPhone|iPad|iPod/.test(navigator.userAgent) && !home && !here && !TEST) {
      splash(`<p>So legst Du die App auf Deinen Home-Bildschirm:</p><ol class="steps"><li>Tippe in Safari auf das Teilen-Symbol ${svg(I.share, 22)}. Je nach Ansicht liegt es hinter den drei Punkten.</li><li>Wähle „Zum Home-Bildschirm“, lass „Als Web-App öffnen“ eingeschaltet und bestätige mit „Hinzufügen“.</li><li>Öffne „Bright Words“ ab jetzt über das neue Symbol.</li></ol>
        <p class="sub">Sammle Favoriten erst dort. Safari und die App auf dem Home-Bildschirm speichern getrennt.</p>${btn('here', 'Nur kurz in Safari ansehen', 'quiet')}`);
      return;
    }
    load();
  }
  if (!TEST && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  boot();
})();
