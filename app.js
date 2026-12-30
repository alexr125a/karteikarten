/* Karteikarten – Logik
   1. Speicher   2. Datei lesen (parseCards)   3. Karteikasten-Regeln   4. Ansichten   5. Start */

/* ---------- 1. Speicher: alles bleibt im Browser dieses Geräts ---------- */
const KEY = 'karteikarten-v1';
let decks = load();

function load() {
  try { return JSON.parse(localStorage.getItem(KEY))?.decks || []; } catch { return []; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ decks })); }
  catch { toast('Speichern hat nicht geklappt. Ist der Browser im privaten Modus oder der Speicher voll?'); }
}
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const newCard = c => ({ id: newId(), q: c.q, a: c.a, topic: c.topic || '', box: 1, due: 0 });

/* ---------- 2. Datei lesen ---------- */
// Diesen Auftrag kopiert die Lehrkraft zu Claude. Das Format darin versteht parseCards().
const PROMPT = `Ich gebe dir einen Hefteintrag (Foto oder Text). Fasse ihn zusammen und mache daraus Karteikarten, mit denen meine Schüler lernen können.

Erstelle eine Textdatei namens karteikarten.txt in genau diesem Format:

# Titel des Hefteintrags
Fach: Name des Fachs

## Unterthema
F: Frage
A: Antwort

F: Nächste Frage
A: Nächste Antwort

Regeln:
- Verwende nur Inhalte aus dem Hefteintrag. Erfinde nichts dazu.
- Eine Karte fragt genau eine Sache ab. Lieber zwei kleine Karten als eine große.
- Decke alles Wichtige ab: Begriffe, Zusammenhänge, Daten, Formeln und Beispiele.
- Stelle Fragen, die man aus dem Kopf beantworten kann, keine Ja/Nein-Fragen.
- Halte Antworten kurz: höchstens 3 Sätze oder eine kurze Liste.
- Schreibe Formeln als normalen Text, zum Beispiel a² + b² = c², nicht in LaTeX.
- Wenn du etwas nicht lesen kannst, rate nicht. Lass es in der Datei weg und sag mir im Chat, welche Stelle es war.

Falls du keine Datei erstellen kannst, schreibe den Inhalt in einen Codeblock, damit ich ihn kopieren kann.`;

const EXAMPLE = `# Die Fotosynthese
Fach: Biologie

## Grundlagen
F: Was passiert bei der Fotosynthese?
A: Pflanzen stellen mithilfe von Lichtenergie aus Kohlenstoffdioxid und Wasser Traubenzucker her. Dabei entsteht Sauerstoff.

F: In welchem Teil der Pflanzenzelle läuft die Fotosynthese ab?
A: In den Chloroplasten.

F: Welche Aufgabe hat das Chlorophyll?
A: Der grüne Blattfarbstoff nimmt die Lichtenergie auf.

## Stoffe
F: Welche zwei Ausgangsstoffe braucht die Fotosynthese?
A: - Kohlenstoffdioxid
- Wasser

F: Wie lautet die Reaktionsgleichung der Fotosynthese?
A: 6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂

F: Wodurch gelangt das Kohlenstoffdioxid in das Blatt?
A: Durch die Spaltöffnungen.`;

const LEAD = '^[\\s>*#•-]{0,8}(?:\\d+[.)]\\s*)?\\**';              // Aufzählungszeichen, Nummern, Sternchen davor
const RE_Q = new RegExp(LEAD + '(?:F|Frage|Q|Question|Vorderseite)\\s*\\d*\\s*\\**\\s*:\\**\\s*(.*)$', 'i');
const RE_A = new RegExp(LEAD + '(?:A|Antwort|Answer|Rückseite)\\s*\\d*\\s*\\**\\s*:\\**\\s*(.*)$', 'i');
const RE_META = new RegExp(LEAD + '(Fach|Titel|Thema)\\s*\\**\\s*:\\**\\s*(.+)$', 'i');
const RE_HEAD = /^\s*(#{1,6})\s+(.+?)\s*#*$/;
const RE_LINE = /^\s*([-*_])(\s*\1){2,}\s*$/;                       // Trennlinie ---
const RE_BULLET = /^\s*(?:[-*•+]|\d+[.)])\s+/;
const RE_TERM = /^(.{1,60}?)(?::|\s[–—-])\s+(.+)$/;                // „Begriff: Erklärung“ oder „Begriff – Erklärung“
const clean = s => String(s ?? '').replace(/\*\*|`/g, '').trim();

/* Macht aus dem Datei-Inhalt { title, subject, cards, guessed, skipped }.
   guessed = es gab keine fertigen Fragen, die Karten wurden aus einer Zusammenfassung abgeleitet. */
function parseCards(raw, fileName = '') {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^\s*```.*$/gm, '').trim();
  const out = { title: '', subject: '', cards: [], guessed: false, skipped: 0 };
  const fromJson = /^[[{]/.test(text) && readJson(text, out);
  if (!fromJson) {
    const lines = text.split('\n');
    if (lines.some(l => RE_Q.test(l))) readQuestions(lines, out);
    else { out.guessed = true; readSummary(lines, out); }
  }
  const all = out.cards.map(c => ({ q: clean(c.q), a: clean(c.a), topic: clean(c.topic) }));
  out.cards = all.filter(c => c.q && c.a);
  out.skipped = all.length - out.cards.length;
  out.title = clean(out.title) || fileName.replace(/\.[^.]+$/, '') || 'Neuer Stapel';
  out.subject = clean(out.subject);
  return out;
}

function readJson(text, out) {
  let d;
  try { d = JSON.parse(text); } catch { return false; }
  const list = Array.isArray(d) ? d : d.karten || d.cards;
  if (!Array.isArray(list)) return false;
  out.title = d.titel || d.title;
  out.subject = d.fach || d.subject;
  out.cards = list.filter(c => c && typeof c === 'object').map(c => ({
    q: c.frage ?? c.question ?? c.q ?? c.front,
    a: c.antwort ?? c.answer ?? c.a ?? c.back,
    topic: c.thema ?? c.topic
  }));
  return true;
}

// Setzt Titel, Fach oder Thema, falls die Zeile so etwas enthält
function readMeta(line, out, setTopic) {
  const m = line.match(RE_META);
  if (!m) return false;
  const k = m[1].toLowerCase();
  if (k === 'fach') out.subject = m[2];
  else if (k === 'titel') out.title = m[2];
  else setTopic(m[2]);
  return true;
}

// Dateien mit „F: … A: …“ (das Format aus dem Auftrag)
function readQuestions(lines, out) {
  let card = null, side = 'q', topic = '';
  for (const line of lines) {
    let m;
    if ((m = line.match(RE_Q))) {
      card = { q: m[1], a: '', topic }; side = 'q'; out.cards.push(card);
    } else if (card && (m = line.match(RE_A))) {
      side = 'a'; card.a += (card.a ? '\n' : '') + m[1];
    } else if ((m = line.match(RE_HEAD))) {
      card = null;
      if (m[1].length === 1 && !out.title) out.title = m[2]; else topic = m[2];
    } else if (RE_LINE.test(line)) card = null;
    else if (card) card[side] += '\n' + line.trimEnd();             // Antwort über mehrere Zeilen
    else readMeta(line, out, t => { topic = t; });
  }
}

// Gewöhnliche Zusammenfassungen: Tabellen, „Begriff: Erklärung“, sonst Überschrift + Text darunter
function readSummary(lines, out) {
  let topic = '', loose = [], open = null, openList = false;
  const flush = () => {
    const a = loose.join('\n').trim();
    if (a && (topic || out.title)) out.cards.push({ q: topic || out.title, a, topic: '' });
    loose = []; open = null; openList = false;
  };
  lines.forEach((line, i) => {
    let m;
    if (!line.trim()) { if (!openList) open = null; return; }
    if (RE_LINE.test(line)) { open = null; openList = false; return; }
    if ((m = line.match(RE_HEAD))) {
      flush();
      if (m[1].length === 1 && !out.title) out.title = m[2]; else topic = m[2];
      return;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const isSep = l => /^\s*\|[\s:|-]+\|\s*$/.test(l || '');
      if (isSep(line) || isSep(lines[i + 1])) return;               // Trennzeile und Tabellenkopf
      const [q, ...rest] = line.trim().slice(1, -1).split('|').map(s => s.trim());
      out.cards.push({ q, a: rest.filter(Boolean).join('\n'), topic });
      return;
    }
    if (readMeta(line, out, t => { flush(); topic = t; })) return;
    const bullet = RE_BULLET.test(line), body = clean(line.replace(RE_BULLET, ''));
    if (open && bullet && (openList || /^\s{2,}/.test(line))) { open.a += '\n- ' + body; return; }
    if (/^.{2,60}:$/.test(body)) {                                  // „Arten:“ und darunter eine Liste
      open = { q: body.slice(0, -1), a: '', topic }; openList = true; out.cards.push(open);
    } else if ((m = body.match(RE_TERM))) {
      open = { q: m[1], a: m[2], topic }; openList = false; out.cards.push(open);
    } else if (open && !openList && !bullet) open.a += ' ' + body;  // umgebrochene Zeile
    else { open = null; openList = false; loose.push(bullet ? '- ' + body : body); }
  });
  flush();
}

// Stapel wieder als Datei schreiben – gleiches Format, so kann man ihn weitergeben
function deckToText(d) {
  let topic = '', s = `# ${d.title}\n` + (d.subject ? `Fach: ${d.subject}\n` : '');
  for (const c of [...d.cards].sort((x, y) => (x.topic || '').localeCompare(y.topic || ''))) {
    if (c.topic && c.topic !== topic) { topic = c.topic; s += `\n## ${topic}\n`; }
    s += `\nF: ${c.q}\nA: ${c.a}\n`;
  }
  return s;
}

/* ---------- 3. Karteikasten: 5 Fächer ----------
   Gewusst → ein Fach weiter, die Karte kommt erst nach WAIT Tagen wieder.
   Nicht gewusst → zurück in Fach 1. */
const WAIT = [0, 0, 1, 3, 7, 14];                                   // Tage Pause für Fach 1 bis 5 (Index 0 unbenutzt)
const today = () => { const d = new Date(); return Math.floor((d - d.getTimezoneOffset() * 6e4) / 864e5); };
const dueCards = d => d.cards.filter(c => c.due <= today());

function rate(card, known) {
  if (!known) { card.box = 1; card.due = today(); }
  // Karten, die heute noch gar nicht dran sind (freies Üben), rücken nicht vor
  else if (card.due <= today()) { card.box = Math.min(5, card.box + 1); card.due = today() + WAIT[card.box]; }
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const plural = n => n === 1 ? '1 Karte' : n + ' Karten';
function nextText(d) {
  if (!d.cards.length) return 'Noch keine Karten';
  const n = dueCards(d).length;
  if (n) return plural(n) + ' heute dran';
  const days = Math.min(...d.cards.map(c => c.due)) - today();
  return 'Weiter geht es ' + (days === 1 ? 'morgen' : `in ${days} Tagen`);
}

/* ---------- 4. Ansichten ---------- */
const app = document.getElementById('app');

// Baut ein Element. Texte landen immer als reiner Text auf der Seite,
// deshalb kann eine hochgeladene Datei keinen Code einschleusen.
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') el.className = v;
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter(x => x != null && x !== false));
  return el;
}
const btn = (text, onclick, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, onclick }, text);
const link = (text, onclick, cls = '') => h('button', { type: 'button', class: 'link ' + cls, onclick }, text);
const show = (...els) => app.replaceChildren(...els.filter(Boolean));
const area = (value, label) => h('textarea', { value, 'aria-label': label, rows: Math.min(8, Math.max(1, Math.ceil(value.length / 60), value.split('\n').length)) });

let toastTimer;
function toast(text, undo) {
  const box = document.getElementById('toast');
  box.replaceChildren(h('div', null, text, undo && h('button', { type: 'button', onclick: () => { box.replaceChildren(); undo(); } }, 'Rückgängig')));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.replaceChildren(), 8000);
}

const TABS = ['#2f6b4f', '#8a4b14', '#6a3fa0', '#a8324a', '#1f6480', '#4b5568'];
const tabColor = s => TABS[[...s.toLowerCase()].reduce((n, c) => n + c.charCodeAt(0), 0) % TABS.length];

function viewHome() {
  if (!decks.length) return viewNew();
  show(
    h('div', { class: 'head' }, h('h1', null, 'Deine Stapel'), h('a', { class: 'btn', href: '#/neu' }, 'Neuer Stapel')),
    h('ul', { class: 'decks' }, decks.map(d => h('li', null,
      h('a', { class: 'deck', href: '#/stapel/' + d.id, style: '--tab:' + tabColor(d.subject || '') },
        h('span', { class: 'tab' }, d.subject || 'Ohne Fach'),
        h('b', null, d.title),
        h('span', { class: dueCards(d).length ? 'due' : 'mute' }, nextText(d)))))));
}

/* Neuer Stapel: Schüler laden die Datei, die sie von der Lehrkraft bekommen haben */
function viewNew() {
  const err = h('p', { class: 'err', role: 'alert', hidden: true });
  const fail = msg => { err.textContent = msg; err.hidden = false; err.scrollIntoView({ block: 'nearest' }); };
  const use = (text, name) => {
    const r = parseCards(text, name);
    if (r.cards.length) { draft = r; location.hash = '#/pruefen'; }
    else fail('Darin habe ich keine Karten gefunden. Prüfe, ob es die richtige Datei ist, oder frag deine Lehrkraft.');
  };
  const readFile = async f => {
    if (!f) return;
    err.hidden = true;
    if (/\.(pdf|docx?|odt|pages|rtf|pptx?|png|jpe?g|heic|webp|zip)$/i.test(f.name) || /^image\//.test(f.type))
      return fail('Diese Datei kann die App nicht lesen. Du brauchst die Textdatei (.txt) mit den Karteikarten von deiner Lehrkraft.');
    if (f.size > 2e6) return fail('Die Datei ist größer als 2 MB. Karteikarten-Dateien sind normalerweise viel kleiner. Prüfe, ob es die richtige ist.');
    try {
      const buf = await f.arrayBuffer();
      let text = new TextDecoder().decode(buf);
      if (text.includes('\uFFFD')) text = new TextDecoder('windows-1252').decode(buf); // ältere Windows-Dateien: Umlaute retten
      use(text, f.name);
    } catch { fail('Die Datei ließ sich nicht öffnen. Versuche es noch einmal.'); }
  };

  const file = h('input', { type: 'file', accept: '.txt,.md,.markdown,.json,text/plain,text/markdown,application/json', hidden: true,
    onchange: () => { readFile(file.files[0]); file.value = ''; } });
  const drop = h('div', { class: 'drop' }, btn('Datei auswählen', () => file.click()), h('p', { class: 'mute', style: 'margin-inline:auto' }, 'oder die Datei hierher ziehen (.txt, .md oder .json)'), file);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); readFile(e.dataTransfer.files[0]); };

  const paste = h('textarea', { rows: 6, placeholder: 'F: Frage\nA: Antwort', 'aria-label': 'Text mit Karteikarten' });

  show(
    h('h1', null, decks.length ? 'Neuer Stapel' : 'Lerne mit deinen Karteikarten'),
    h('p', null, 'Lade die Datei, die du von deiner Lehrkraft bekommen hast. Die App macht daraus Karteikarten.'),
    drop, err,
    h('details', null, h('summary', null, 'Text einfügen statt Datei laden'), paste,
      h('div', { class: 'acts' }, btn('Karten erstellen', () => { err.hidden = true; use(paste.value, ''); }))),
    h('div', { class: 'acts' }, link('Mit einem Beispiel ausprobieren', () => use(EXAMPLE, ''))),
    h('p', { class: 'mute', style: 'margin-top:40px' }, 'Du bist Lehrkraft? ', h('a', { href: '#/lehrkraft' }, 'So erstellst du Karteikarten')));
}

/* Für Lehrkräfte: Hefteintrag → Claude → Datei → Klasse */
function viewTeacher() {
  const prompt = h('textarea', { value: PROMPT, readOnly: true, rows: 12, 'aria-label': 'Auftrag für Claude' });
  const more = h('details', null, h('summary', null, 'Auftrag ansehen'), prompt);
  const copy = btn('Auftrag kopieren', async () => {
    try { await navigator.clipboard.writeText(PROMPT); toast('Auftrag kopiert'); }
    catch { more.open = true; prompt.focus(); prompt.select(); toast('Der Text ist markiert. Bitte von Hand kopieren.'); }
  });
  const step = (title, text, ...more) => h('li', null, h('div', null, h('h2', null, title), h('p', null, text), ...more));
  show(
    h('h1', null, 'Karteikarten für deine Klasse erstellen'),
    h('ol', { class: 'steps' },
      step('Auftrag kopieren', 'Der Auftrag sagt Claude, wie die Karten aussehen sollen.', copy, more),
      step('Hefteintrag an Claude geben', 'Füge den Auftrag bei Claude ein und hänge ein Foto oder den Text des Hefteintrags an. Achte darauf, dass keine Schülernamen zu sehen sind. Speichere die Datei, die du zurückbekommst.'),
      step('Karten prüfen', 'Lade die Datei hier in die App und lies die Karten durch. Nach dem Speichern kannst du sie im Stapel ändern und mit „Als Datei speichern“ wieder herunterladen.',
        h('a', { class: 'btn', href: '#/neu' }, 'Datei laden')),
      step('Datei weitergeben', 'Gib die Datei an deine Klasse, zum Beispiel über eure Lernplattform. Die Schüler laden sie in der App und können loslernen.')));
}

/* Vorschau: Karten prüfen und ändern, bevor sie gespeichert werden */
let draft = null;                                                   // die gerade geladene, noch nicht gespeicherte Datei
function viewPreview(r) {
  const title = h('input', { value: r.title });
  const subject = h('input', { value: r.subject, placeholder: 'z. B. Biologie' });
  const names = h('div', { class: 'two' }, h('label', null, 'Titel', title), h('label', null, 'Fach', subject));
  const same = decks.find(d => d.title.toLowerCase() === r.title.toLowerCase());
  const target = h('select', { onchange: () => { names.hidden = !!target.value; } },
    h('option', { value: '' }, 'Neuen Stapel anlegen'), decks.map(d => h('option', { value: d.id }, `Zu „${d.title}“ hinzufügen`)));
  if (same) { target.value = same.id; names.hidden = true; }

  const count = h('h1');
  const saveBtn = btn('Karten speichern', store);
  const rows = r.cards.map(c => {
    const q = area(c.q, 'Frage'), a = area(c.a, 'Antwort');
    const row = { q, a, topic: c.topic, on: true };
    row.el = h('li', null, q, a, h('div', { class: 'acts' }, link('Karte weglassen', () => { row.on = false; row.el.remove(); update(); }, 'del')));
    return row;
  });
  function update() {
    const n = rows.filter(x => x.on).length;
    count.textContent = n === 1 ? '1 Karte erkannt' : n + ' Karten erkannt';
    saveBtn.disabled = !n;
  }
  function store() {
    let cards = rows.filter(x => x.on).map(x => ({ q: x.q.value.trim(), a: x.a.value.trim(), topic: x.topic })).filter(c => c.q && c.a);
    if (!cards.length) return toast('Jede Karte braucht eine Frage und eine Antwort.');
    let deck = decks.find(d => d.id === target.value);
    if (deck) {                                                     // Doppelte Fragen auslassen, Lernstand bleibt erhalten
      const before = cards.length, known = new Set(deck.cards.map(c => c.q.toLowerCase()));
      cards = cards.filter(c => !known.has(c.q.toLowerCase()));
      deck.cards.push(...cards.map(newCard));
      const dup = before - cards.length;
      toast(`${plural(cards.length)} hinzugefügt` + (dup ? `, ${dup} schon vorhanden` : ''));
    } else {
      deck = { id: newId(), title: title.value.trim() || 'Neuer Stapel', subject: subject.value.trim(), cards: cards.map(newCard) };
      decks.unshift(deck);
    }
    save(); draft = null;
    location.replace('#/stapel/' + deck.id);                       // „Zurück“ führt so nicht wieder in die Vorschau
  }
  update();
  show(count,
    h('p', null, r.guessed
      ? 'In der Datei standen keine fertigen Fragen. Die Karten sind aus der Zusammenfassung abgeleitet, schau sie bitte kurz durch.'
      : 'Schau kurz drüber. Du kannst jede Karte direkt ändern.'),
    r.skipped > 0 && h('p', { class: 'err' }, `${plural(r.skipped)} ohne Frage oder Antwort ausgelassen.`),
    decks.length > 0 && h('label', { style: 'margin-top:18px' }, 'Wohin?', target),
    names, h('ul', { class: 'cards' }, rows.map(x => x.el)),
    h('div', { class: 'acts stick' }, saveBtn, link('Abbrechen', () => { draft = null; location.replace('#/neu'); })));
}

/* Ein Stapel: lernen, Lernstand, Karten bearbeiten */
function viewDeck(d) {
  const due = dueCards(d).length;
  const redraw = () => { save(); viewDeck(d); };
  const list = h('ul', { class: 'cards' }, d.cards.map(cardRow));

  function cardRow(c) {
    const li = h('li', null, h('div', { class: 'q' }, c.q), h('div', { class: 'a' }, c.a),
      h('div', { class: 'acts' },
        link('Bearbeiten', () => li.replaceWith(editRow(c))),
        link('Löschen', () => {
          const i = d.cards.indexOf(c);
          d.cards.splice(i, 1); redraw();
          toast('Karte gelöscht', () => { d.cards.splice(i, 0, c); save(); route(); });
        }, 'del')));
    return li;
  }
  function editRow(c) {                                             // ohne c: neue Karte
    const q = area(c?.q || '', 'Frage'), a = area(c?.a || '', 'Antwort');
    q.placeholder = 'Frage'; a.placeholder = 'Antwort';
    const li = h('li', null, q, a, h('div', { class: 'acts' },
      btn('Speichern', () => {
        const v = { q: q.value.trim(), a: a.value.trim() };
        if (!v.q || !v.a) return toast('Die Karte braucht eine Frage und eine Antwort.');
        if (c) Object.assign(c, v); else d.cards.unshift(newCard(v));
        redraw();
      }),
      link('Abbrechen', () => c ? li.replaceWith(cardRow(c)) : li.remove())));
    setTimeout(() => q.focus());
    return li;
  }

  show(
    h('p', { class: 'mute' }, d.subject || 'Ohne Fach'),
    h('h1', null, d.title),
    h('p', null, nextText(d)),
    d.cards.length > 0 && h('div', { class: 'acts' },
      h('a', { class: 'btn big', href: '#/lernen/' + d.id }, due ? 'Jetzt lernen' : 'Trotzdem alle üben')),
    h('h2', null, 'Dein Karteikasten'),
    h('ol', { class: 'boxes' }, [1, 2, 3, 4, 5].map(n =>
      h('li', null, h('b', null, String(d.cards.filter(c => c.box === n).length)), 'Fach ' + n))),
    h('p', { class: 'mute' }, 'Gewusste Karten rücken ein Fach weiter und kommen seltener dran. Nicht gewusste gehen zurück in Fach 1.'),
    h('div', { class: 'head', style: 'margin-top:36px' }, h('h2', { style: 'margin:0' }, plural(d.cards.length)),
      link('Karte hinzufügen', () => list.prepend(editRow()))),
    list,
    h('div', { class: 'acts' },
      btn('Als Datei speichern', () => {
        const url = URL.createObjectURL(new Blob([deckToText(d)], { type: 'text/plain;charset=utf-8' }));
        h('a', { href: url, download: d.title.replace(/[\\/:*?"<>|]/g, '-') + '.txt' }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, 'ghost'),
      link('Stapel löschen', () => {
        const i = decks.indexOf(d);
        decks.splice(i, 1); save(); location.hash = '#/';
        toast('Stapel gelöscht', () => { decks.splice(i, 0, d); save(); route(); });
      }, 'del')),
    h('p', { class: 'mute' }, 'Die Datei kannst du weitergeben. Andere laden sie bei sich als neuen Stapel. Dein Lernstand ist nicht enthalten.'));
}

/* Lernen: eine Karte nach der anderen */
function viewStudy(d) {
  const due = dueCards(d);
  const queue = shuffle(due.length ? due : [...d.cards]);
  const total = queue.length, missed = new Set();
  if (!total) { location.replace('#/stapel/' + d.id); return; }
  next();

  function next() {
    const done = total - queue.length, c = queue[0];
    if (!c) return finish();
    const face = (side, text, name) => h('span', { class: 'face ' + side },
      h('small', null, h('span', null, c.topic || d.title), h('span', null, name)), h('span', { class: 'txt' }, text));
    const front = face('front', c.q, 'Frage'), back = face('back', c.a, 'Antwort');
    back.setAttribute('aria-hidden', 'true');
    const card = h('button', { type: 'button', class: 'flip', onclick: flip }, h('span', { class: 'turn' }, front, back));
    const acts = h('div', { class: 'answer' }, btn('Umdrehen', flip, 'big'));

    function flip() {
      const on = card.classList.toggle('on');
      front.setAttribute('aria-hidden', on); back.setAttribute('aria-hidden', !on);
      if (on) acts.replaceChildren(btn('Nochmal', () => answer(false), 'bad big'), btn('Gewusst', () => answer(true), 'good big'));
    }
    function answer(known) {
      rate(c, known); save();
      queue.shift();
      if (!known) { missed.add(c.id); queue.splice(3, 0, c); }      // kommt gleich noch einmal dran
      next();
    }
    onKey = e => {
      if (!card.classList.contains('on')) return;
      if (e.key === '1' || e.key === 'ArrowLeft') answer(false);
      if (e.key === '2' || e.key === 'ArrowRight') answer(true);
    };
    show(
      h('div', { class: 'head' }, h('span', { class: 'mute' }, `${done} von ${total} geschafft`), h('a', { href: '#/stapel/' + d.id }, 'Beenden')),
      h('div', { class: 'bar' }, h('span', { style: `width:${done / total * 100}%` })),
      card, acts);
    card.focus({ preventScroll: true });
  }
  function finish() {
    onKey = null;
    show(h('h1', null, 'Geschafft!'),
      h('p', null, missed.size
        ? `${total - missed.size} von ${plural(total)} beim ersten Mal gewusst. Bei ${missed.size} hat es einen zweiten Anlauf gebraucht.`
        : total === 1 ? 'Die Karte hast du gleich beim ersten Mal gewusst.' : `Alle ${total} Karten gleich beim ersten Mal gewusst.`),
      h('p', { class: 'mute' }, nextText(d) + '.'),
      h('div', { class: 'acts' }, h('a', { class: 'btn', href: '#/' }, 'Zu deinen Stapeln'), h('a', { class: 'btn ghost', href: '#/stapel/' + d.id }, 'Stapel ansehen')));
  }
}

/* ---------- 5. Start: die Adresse (#/…) bestimmt die Ansicht ---------- */
let onKey = null;
function route() {
  onKey = null;
  const [, view, id] = location.hash.split('/');
  const deck = decks.find(d => d.id === id);
  if (view === 'neu') viewNew();
  else if (view === 'lehrkraft') viewTeacher();
  else if (view === 'pruefen' && draft) viewPreview(draft);
  else if (view === 'stapel' && deck) viewDeck(deck);
  else if (view === 'lernen' && deck) viewStudy(deck);
  else viewHome();
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);
addEventListener('keydown', e => { if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) onKey?.(e); });
// Datei neben das Feld gezogen: Browser soll sie nicht einfach öffnen
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => e.preventDefault());
// In zwei Fenstern offen: Änderungen aus dem anderen übernehmen, damit nichts überschrieben wird
addEventListener('storage', e => { if (e.key === KEY) { decks = load(); route(); } });
route();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
