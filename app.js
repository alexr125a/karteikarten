/* Karteikarten – Logik
   1. Speicher   2. Datei lesen (parseCards)   3. Karteikasten-Regeln
   4. Teilen und Sichern   5. Bausteine   6. Ansichten   7. Start */

/* ---------- 1. Speicher: alles bleibt im Browser dieses Geräts ---------- */
const KEY = 'karteikarten-v1';
let { decks, days } = load();                                       // days: wie viele Karten an welchem Tag gelernt wurden

function load() {
  let d;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch { /* leer anfangen */ }
  return { decks: d?.decks || [], days: d?.days || {} };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ decks, days })); }
  catch { toast('Speichern hat nicht geklappt. Ist der Browser im privaten Modus oder der Speicher voll?'); }
}
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const newCard = c => ({ id: newId(), q: c.q, a: c.a, topic: c.topic || '', box: 1, due: 0 });

/* ---------- 2. Datei lesen ---------- */
// Diesen Auftrag kopiert die Lehrkraft zu Claude. Das Format darin versteht parseCards().
const prompt = ({ grade, count } = {}) => `Ich gebe dir einen Hefteintrag (Foto oder Text). Fasse ihn zusammen und mache daraus Karteikarten, mit denen meine Schüler lernen können.${grade ? ` Die Schüler sind in Klasse ${grade}. Passe Sprache und Schwierigkeit daran an.` : ''}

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
- Eine Karte fragt genau eine Sache ab. Lieber zwei kleine Karten als eine große.${count ? `\n- Erstelle ungefähr ${count} Karten, aber weniger, wenn der Hefteintrag nicht so viel hergibt.` : ''}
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
   Nicht gewusst → zurück in Fach 1.
   Tage sind durchgezählte Nummern (Tage seit 1970), damit man leicht rechnen kann. */
const WAIT = [0, 0, 1, 3, 7, 14];                                   // Tage Pause für Fach 1 bis 5 (Index 0 unbenutzt)
const today = () => { const d = new Date(); return Math.floor((d - d.getTimezoneOffset() * 6e4) / 864e5); };
const dueCards = d => d.cards.filter(c => c.due <= today());
const mastery = d => d.cards.length ? d.cards.reduce((n, c) => n + c.box - 1, 0) / (d.cards.length * 4) : 0; // 0 = alles neu, 1 = alles in Fach 5

function rate(card, known, deck) {
  if (!known) { card.box = 1; card.due = today(); }
  // Karten, die heute noch gar nicht dran sind (freies Üben), rücken nicht vor
  else if (card.due <= today()) { card.box = Math.min(5, card.box + 1); card.due = today() + WAIT[card.box]; capDue(card, deck); }
}
// Steht ein Test an, kommt jede Karte spätestens am Tag davor noch einmal dran
function capDue(card, deck) {
  if (deck?.exam > today() && card.due >= deck.exam) card.due = Math.max(today() + 1, deck.exam - 1);
}
// Lernserie: wie viele Tage in Folge gelernt? Heute zählt erst mit, wenn schon gelernt wurde.
function streak() {
  let d = days[today()] ? today() : today() - 1, n = 0;
  while (days[d]) { n++; d--; }
  return n;
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const plural = n => n === 1 ? '1 Karte' : n + ' Karten';
const inDays = n => n === 0 ? 'heute' : n === 1 ? 'morgen' : `in ${n} Tagen`;
const examText = d => d.exam >= today() ? 'Test ' + inDays(d.exam - today()) : '';
function nextText(d) {
  if (!d.cards.length) return 'Noch keine Karten';
  const n = dueCards(d).length;
  return n ? plural(n) + ' heute dran' : 'Weiter geht es ' + inDays(Math.min(...d.cards.map(c => c.due)) - today());
}

/* ---------- 4. Teilen und Sichern ---------- */
// Ein Stapel als Link: Der Text wird verkleinert und hinter das # der Adresse geschrieben.
// Dieser Teil der Adresse wird nie an einen Server geschickt.
async function pack(text) {
  const zip = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  let s = '';
  for (const b of new Uint8Array(await new Response(zip).arrayBuffer())) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function unpack(code) {
  const bytes = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const dec = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + dec.decode();
    text += dec.decode(value, { stream: true });
    if (text.length > 2e6) { reader.cancel(); throw new Error('zu groß'); }
  }
}
function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  h('a', { href: url, download: name.replace(/[\\/:*?"<>|]/g, '-') }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const backupText = () => JSON.stringify({ sicherung: 1, decks, days });

// Sicherung zurückholen: fehlende Stapel kommen dazu, vorhandene bleiben unverändert.
// Gibt null zurück, wenn der Text keine Sicherung ist, sonst die Zahl der neuen Stapel.
function restore(text) {
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (!d?.sicherung || !Array.isArray(d.decks)) return null;
  const int = (v, min, max, def) => Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : def;
  const fresh = d.decks.filter(x => x && Array.isArray(x.cards) && !decks.some(o => o.id === x.id)).map(x => ({
    id: /^\w+$/.test(x.id) ? x.id : newId(), title: String(x.title || 'Stapel'), subject: String(x.subject || ''),
    exam: int(x.exam, 0, 1e6, 0), swap: !!x.swap,
    cards: x.cards.filter(c => c?.q && c?.a).map(c => ({
      id: newId(), q: String(c.q), a: String(c.a), topic: String(c.topic || ''), box: int(c.box, 1, 5, 1), due: int(c.due, 0, today() + 14, 0) }))
  }));
  decks.push(...fresh);
  for (const [k, n] of Object.entries(d.days || {})) if (/^\d+$/.test(k) && n > 0) days[k] = Math.max(days[k] || 0, Number(n));
  save();
  return fresh.length;
}

/* ---------- 5. Bausteine für die Ansichten ---------- */
const app = document.getElementById('app');
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches; // „Bewegung reduzieren“ ist an

// Baut ein Element. Texte landen immer als reiner Text auf der Seite,
// deshalb kann eine hochgeladene Datei keinen Code einschleusen.
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') el.className = v;
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter(x => x != null && x !== false && x !== ''));
  return el;
}
const btn = (text, onclick, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, onclick }, text);
const link = (text, onclick, cls = '') => h('button', { type: 'button', class: 'link ' + cls, onclick }, text);
function show(...els) {
  app.classList.remove('enter');                                    // Einblenden gibt es nur beim Seitenwechsel, siehe route()
  app.replaceChildren(...els.filter(Boolean));
}
const area = (value, label) => h('textarea', { value, 'aria-label': label, rows: Math.min(8, Math.max(1, Math.ceil(value.length / 60), value.split('\n').length)) });
const meter = (part, cls = '') => h('span', { class: 'meter ' + cls }, h('span', { style: `width:${Math.round(part * 100)}%` }));

let toastTimer;
function toast(text, undo) {
  const box = document.getElementById('toast');
  box.replaceChildren(h('div', null, text, undo && h('button', { type: 'button', onclick: () => { box.replaceChildren(); undo(); } }, 'Rückgängig')));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.replaceChildren(), undo ? 8000 : 4000);
}

const TABS = ['#2f6b4f', '#8a4b14', '#6a3fa0', '#a8324a', '#1f6480', '#8a2f7a'];
const tabColor = s => TABS[[...s.toLowerCase()].reduce((n, c) => n + c.charCodeAt(0), 0) % TABS.length];
const tint = d => document.body.style.setProperty('--tab', tabColor(d.subject || ''));

// Konfetti aus winzigen Karteikarten
function confetti() {
  if (calm()) return;
  const box = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  document.body.append(box);
  for (let i = 0; i < 36; i++) {
    const bit = h('i', { style: `left:${Math.random() * 100}%;--c:${TABS[i % TABS.length]}` });
    box.append(bit);
    bit.animate([
      { transform: `translateY(-10vh) rotate(${Math.random() * 360}deg)` },
      { transform: `translate(${Math.random() * 160 - 80}px, 110vh) rotate(${Math.random() * 1080 - 540}deg) rotateX(720deg)` }
    ], { duration: 1600 + Math.random() * 1400, delay: Math.random() * 400, easing: 'cubic-bezier(.3,.3,.6,1)', fill: 'both' });
  }
  setTimeout(() => box.remove(), 3500);
}

/* ---------- 6. Ansichten ---------- */
function viewHome() {
  if (!decks.length) return viewNew();
  const due = decks.reduce((n, d) => n + dueCards(d).length, 0), now = days[today()] || 0, run = streak();
  const week = [6, 5, 4, 3, 2, 1, 0].map(back => {
    const day = today() - back, name = new Date(day * 864e5).toLocaleDateString('de-DE', { weekday: 'short', timeZone: 'UTC' });
    return h('li', { class: (days[day] ? 'on' : '') + (back ? '' : ' now'), 'aria-label': `${name}: ${days[day] ? 'gelernt' : 'nicht gelernt'}` }, h('span'), name);
  });
  show(
    h('section', { class: 'today' },
      h('div', null,
        h('h1', null, due ? plural(due) + (due === 1 ? ' ist' : ' sind') + ' heute dran' : 'Für heute bist du fertig'),
        h('p', null, now ? `Heute schon ${plural(now)} gelernt.` : due ? 'Ein paar Minuten reichen.' : 'Morgen geht es weiter.'),
        due > 0 && h('a', { class: 'btn light', href: '#/heute' }, 'Jetzt lernen')),
      h('div', { class: 'run' }, run ? [h('b', null, run === 1 ? '1 Tag' : `${run} Tage`), ' in Folge gelernt'] : 'Starte heute deine Lernserie', h('ol', { class: 'week' }, week))),
    h('div', { class: 'head gap' }, h('h2', null, 'Deine Stapel'), h('a', { class: 'btn ghost', href: '#/neu' }, 'Neuer Stapel')),
    h('ul', { class: 'decks' }, decks.map(d => h('li', null,
      h('a', { class: 'deck', href: '#/stapel/' + d.id, style: '--tab:' + tabColor(d.subject || '') },
        h('span', { class: 'tab' }, d.subject || 'Ohne Fach'),
        h('b', null, d.title),
        h('span', { class: dueCards(d).length ? 'due' : 'mute' }, nextText(d)),
        examText(d) && h('span', { class: 'exam' }, examText(d)),
        meter(mastery(d)),
        h('span', { class: 'mute small' }, `${Math.round(mastery(d) * 100)} % sicher`))))),
    h('section', { class: 'keep' },
      h('h2', null, 'Karten und Lernstand sichern'),
      h('p', { class: 'mute' }, 'Alles liegt nur auf diesem Gerät. Mit einer Sicherung kannst du es auf ein anderes Gerät mitnehmen. Lade sie dort über „Neuer Stapel“.',
        !matchMedia('(display-mode: standalone)').matches && ' Safari kann Webseiten-Daten löschen, wenn du die App länger nicht öffnest. Leg sie deshalb über „Teilen“ auf den Home-Bildschirm und lade deine Sicherung dort.'),
      btn('Sicherung speichern', () => { download('karteikarten-sicherung.json', backupText(), 'application/json'); }, 'ghost')));
}

/* Neuer Stapel: Schüler laden die Datei, die sie von der Lehrkraft bekommen haben */
function viewNew() {
  const err = h('p', { class: 'err', role: 'alert', hidden: true });
  const fail = msg => { err.textContent = msg; err.hidden = false; err.scrollIntoView({ block: 'nearest' }); };
  const use = (text, name) => {
    const back = restore(text);
    if (back !== null) {
      toast(back ? `Sicherung geladen: ${back === 1 ? '1 Stapel' : back + ' Stapel'} zurückgeholt` : 'Die Stapel aus der Sicherung sind schon alle da');
      if (location.hash === '#/') route(); else location.hash = '#/';
      return;
    }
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
  const drop = h('div', { class: 'drop' },
    h('div', { class: 'fan', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    btn('Datei auswählen', () => file.click()), h('p', { class: 'mute' }, 'oder die Datei hierher ziehen (.txt, .md oder .json)'), file);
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
  const pick = (first, list, name) => h('select', { onchange: fill }, h('option', { value: '' }, first), list.map(v => h('option', { value: v }, name(v))));
  const grade = pick('Keine Angabe', [5, 6, 7, 8, 9, 10, 11, 12, 13], v => 'Klasse ' + v);
  const count = pick('Claude entscheidet', [10, 20, 30], v => 'Etwa ' + v);
  const text = h('textarea', { readOnly: true, rows: 12, 'aria-label': 'Auftrag für Claude' });
  function fill() { text.value = prompt({ grade: grade.value, count: count.value }); }
  fill();
  const more = h('details', null, h('summary', null, 'Auftrag ansehen'), text);
  const copy = btn('Auftrag kopieren', async () => {
    try { await navigator.clipboard.writeText(text.value); toast('Auftrag kopiert'); }
    catch { more.open = true; text.focus(); text.select(); toast('Der Text ist markiert. Bitte von Hand kopieren.'); }
  });
  const step = (title, body, ...more) => h('li', null, h('div', null, h('h2', null, title), h('p', null, body), ...more));
  show(
    h('h1', null, 'Karteikarten für deine Klasse erstellen'),
    h('ol', { class: 'steps' },
      step('Auftrag kopieren', 'Der Auftrag sagt Claude, wie die Karten aussehen sollen.',
        h('div', { class: 'two' }, h('label', null, 'Klassenstufe', grade), h('label', null, 'Anzahl der Karten', count)),
        h('div', { class: 'acts' }, copy), more),
      step('Hefteintrag an Claude geben', 'Füge den Auftrag bei Claude ein und hänge ein Foto oder den Text des Hefteintrags an. Achte darauf, dass keine Schülernamen zu sehen sind. Speichere die Datei, die du zurückbekommst.'),
      step('Karten prüfen', 'Lade die Datei hier in die App und lies die Karten durch. Falsches kannst du direkt ändern.',
        h('a', { class: 'btn', href: '#/neu' }, 'Datei laden')),
      step('An die Klasse weitergeben', 'Öffne den gespeicherten Stapel und tippe unten auf „Link teilen“. Die Schüler öffnen den Link und können loslernen. Du kannst den Stapel dort auch als Datei speichern.')));
}

/* Geteilter Link: Karten auspacken und in der Vorschau zeigen */
async function viewShared(code) {
  const my = session;
  show(h('p', null, 'Karten werden geladen …'));
  let r;
  try { r = parseCards(await unpack(code)); } catch { /* unvollständiger Link, siehe unten */ }
  if (my !== session) return;
  if (r?.cards.length) { draft = r; location.replace('#/pruefen'); }
  else show(h('h1', null, 'Der Link funktioniert nicht'), h('p', null, 'Wahrscheinlich wurde er nicht vollständig kopiert. Lass ihn dir noch einmal schicken.'), h('div', { class: 'acts' }, h('a', { class: 'btn', href: '#/' }, 'Zur Startseite')));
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
    navigator.storage?.persist?.().catch(() => {});                 // Browser bitten, die Daten nicht von selbst zu löschen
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

// Der Karteikasten als Bild: fünf Fächer, der Kartenstapel darin wächst mit der Anzahl
function boxesView(d) {
  const n = [1, 2, 3, 4, 5].map(b => d.cards.filter(c => c.box === b).length), max = Math.max(1, ...n);
  return h('ol', { class: 'boxes' }, n.map((x, i) => h('li', null,
    h('b', null, String(x)),
    h('span', { class: 'slot' }, x > 0 && h('span', { class: 'pile', style: `height:${12 + x / max * 88}%;animation-delay:${i * 70}ms` })),
    'Fach ' + (i + 1))));
}

/* Ein Stapel: lernen, Lernstand, Karten bearbeiten */
function viewDeck(d) {
  const due = dueCards(d).length, quizOk = new Set(d.cards.map(c => c.a)).size >= 4;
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
        }, 'del'),
        h('span', { class: 'mute small' }, 'Fach ' + c.box)));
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

  const search = h('input', { type: 'search', placeholder: 'Karten durchsuchen', 'aria-label': 'Karten durchsuchen', oninput: () => {
    const s = search.value.trim().toLowerCase();
    [...list.children].forEach(li => { li.hidden = !li.textContent.toLowerCase().includes(s); });
  } });
  const exam = h('input', { type: 'date', value: d.exam ? new Date(d.exam * 864e5).toISOString().slice(0, 10) : '', onchange: () => {
    d.exam = exam.value ? Math.round(Date.parse(exam.value) / 864e5) : 0;
    d.cards.forEach(c => capDue(c, d));
    save(); examNote();
  } });
  const note = h('p', { class: 'mute' });
  const examNote = () => { note.textContent = !d.exam ? 'Trag das Datum ein, dann kommt jede Karte vorher noch einmal dran.' : d.exam < today() ? 'Der Termin ist vorbei.' : `${examText(d)}. Bis dahin kommt jede Karte noch einmal dran.`; };
  examNote();
  const swap = h('input', { type: 'checkbox', checked: !!d.swap, onchange: () => { d.swap = swap.checked; save(); } });

  // Der Link wird vorab gebaut: Safari erlaubt Teilen und Kopieren nur direkt beim Antippen
  let url = '';
  const shareBtn = btn('Link teilen', async () => {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: d.title, url });
      else { await navigator.clipboard.writeText(url); toast('Link kopiert'); }
    } catch (e) { if (e.name !== 'AbortError') toast('Teilen hat nicht geklappt. Speichere den Stapel als Datei und gib sie weiter.'); }
  }, 'ghost');
  shareBtn.hidden = true;
  if (location.protocol !== 'file:' && window.CompressionStream && d.cards.length)
    pack(deckToText(d)).then(code => {
      url = location.origin + location.pathname + '#/teilen/' + code;
      shareBtn.hidden = url.length > 12000;                         // sehr lange Links schneiden manche Messenger ab
    }).catch(() => {});

  show(
    h('div', { class: 'cover', style: '--tab:' + tabColor(d.subject || '') },
      h('span', { class: 'tab' }, d.subject || 'Ohne Fach'),
      h('h1', null, d.title),
      h('p', null, [nextText(d), examText(d)].filter(Boolean).join(' · '))),
    d.cards.length > 0 && h('div', { class: 'modes' },
      h('a', { class: 'mode main', href: '#/lernen/' + d.id }, h('b', null, due ? 'Lernen' : 'Trotzdem üben'), h('span', null, due ? plural(due) + (due === 1 ? ' ist' : ' sind') + ' heute dran' : 'Alle Karten durchgehen')),
      quizOk
        ? h('a', { class: 'mode', href: '#/quiz/' + d.id }, h('b', null, 'Quiz'), h('span', null, 'Die richtige von vier Antworten finden'))
        : h('div', { class: 'mode off' }, h('b', null, 'Quiz'), h('span', null, 'Ab vier Karten mit verschiedenen Antworten'))),
    d.cards.length > 0 && h('label', { class: 'check' }, swap, 'Beim Lernen zuerst die Antwort zeigen'),
    h('h2', null, 'Dein Karteikasten'),
    boxesView(d),
    h('p', { class: 'mute' }, 'Gewusste Karten rücken ein Fach weiter und kommen seltener dran. Nicht gewusste gehen zurück in Fach 1.'),
    h('h2', null, 'Wann ist der Test?'),
    h('div', { class: 'date' }, exam, note),
    h('div', { class: 'head gap' }, h('h2', null, plural(d.cards.length)),
      link('Karte hinzufügen', () => list.prepend(editRow()))),
    d.cards.length > 7 && search,
    list,
    h('h2', null, 'Stapel weitergeben'),
    h('p', { class: 'mute' }, 'Andere bekommen die Karten, aber nicht deinen Lernstand.'),
    h('div', { class: 'acts' }, shareBtn,
      btn('Als Datei speichern', () => download(d.title + '.txt', deckToText(d)), 'ghost'),
      link('Stapel löschen', () => {
        const i = decks.indexOf(d);
        decks.splice(i, 1); save(); location.hash = '#/';
        toast('Stapel gelöscht', () => { decks.splice(i, 0, d); save(); route(); });
      }, 'del')));
}

const bump = n => { days[today()] = Math.max(0, (days[today()] || 0) + n); };
const studyHead = (done, total, back, undo) => [
  h('div', { class: 'head' }, h('span', { class: 'mute' }, `${done} von ${total} geschafft`),
    h('span', null, undo && link('Zurücknehmen', undo), ' ', h('a', { class: 'quit', href: back }, 'Beenden'))),
  meter(done / total, 'wide')];

/* Lernen: eine Karte nach der anderen. items = [{ c: Karte, d: Stapel }] */
function viewStudy(items, back) {
  const my = session;
  let queue = shuffle([...items]), missed = new Set(), last = null;
  const total = queue.length;
  if (!total) { location.replace(back); return; }
  next();

  function next() {
    const done = total - queue.length, item = queue[0];
    if (!item) return viewResult(items, missed, back);
    const { c, d } = item;
    tint(d);
    let busy = false, dragged = false, startX = null, dx = 0;
    const face = (side, text, name) => h('span', { class: 'face ' + side },
      h('small', null, h('span', null, c.topic || d.title), h('span', null, name)), h('span', { class: 'txt' }, text));
    const sides = [[c.q, 'Frage'], [c.a, 'Antwort']];
    if (d.swap) sides.reverse();
    const front = face('front', ...sides[0]), rear = face('back', ...sides[1]);
    rear.setAttribute('aria-hidden', 'true');
    const card = h('button', { type: 'button', class: 'flip', onclick: () => { if (dragged) dragged = false; else flip(); } },
      h('span', { class: 'turn' }, front, rear),
      h('span', { class: 'stamp yes', 'aria-hidden': 'true' }, 'Gewusst'), h('span', { class: 'stamp no', 'aria-hidden': 'true' }, 'Nochmal'));
    const acts = h('div', { class: 'answer' }, btn('Umdrehen', flip, 'big'));
    const tip = h('p', { class: 'mute tip' }, 'Tippe auf die Karte, um sie umzudrehen.');

    function flip() {
      if (busy) return;
      const on = card.classList.toggle('on');
      front.setAttribute('aria-hidden', on); rear.setAttribute('aria-hidden', !on);
      if (on && !card.dataset.seen) {
        card.dataset.seen = '1';
        acts.replaceChildren(btn('Nochmal', () => answer(false), 'bad big'), btn('Gewusst', () => answer(true), 'good big'));
        tip.textContent = 'Du kannst die Karte auch wischen: rechts gewusst, links nochmal.';
      }
    }
    // Wischen: die Karte folgt dem Finger, ab 90 Pixeln zählt es als Antwort
    const move = (x, smooth) => {
      dx = x;
      card.style.transition = smooth ? '' : 'none';
      card.style.transform = x ? `translateX(${x}px) rotate(${x / 22}deg)` : '';
      card.style.setProperty('--yes', Math.min(1, Math.max(0, x / 90)));
      card.style.setProperty('--no', Math.min(1, Math.max(0, -x / 90)));
    };
    card.onpointerdown = e => { dragged = false; if (card.dataset.seen && !busy && e.button === 0) startX = e.clientX; };
    card.onpointermove = e => {
      if (startX === null) return;
      const x = e.clientX - startX;
      if (!dragged && Math.abs(x) < 8) return;
      // Nur die Maus muss festgehalten werden, bei Touch macht das der Browser selbst
      if (!dragged) { dragged = true; if (e.pointerType === 'mouse') card.setPointerCapture(e.pointerId); }
      move(x);
    };
    card.onpointerup = () => {
      if (startX === null) return;
      startX = null;
      if (Math.abs(dx) > 90) answer(dx > 0); else move(0, true);
    };
    card.onpointercancel = () => { startX = null; dragged = false; move(0, true); };

    function answer(known) {
      if (busy) return;
      busy = true;
      last = { queue: [...queue], missed: new Set(missed), c, box: c.box, due: c.due };
      rate(c, known, d); bump(1); save();
      queue.shift();
      if (!known) { missed.add(item); queue.splice(3, 0, item); }   // kommt gleich noch einmal dran
      if (calm()) return next();
      card.style.transition = '';
      card.style.transform = `translateX(${known ? 120 : -120}%) rotate(${known ? 14 : -14}deg)`;
      card.style.opacity = 0;
      setTimeout(() => { if (my === session) next(); }, 220);
    }
    function undo() {
      if (busy) return;
      Object.assign(last.c, { box: last.box, due: last.due });
      queue = last.queue; missed = last.missed; last = null;
      bump(-1); save(); next();
    }
    onKey = e => {
      if (!card.dataset.seen) return;
      if (e.key === '1' || e.key === 'ArrowLeft') answer(false);
      if (e.key === '2' || e.key === 'ArrowRight') answer(true);
    };
    show(...studyHead(done, total, back, last && undo),
      h('div', { class: 'stack n' + Math.min(3, queue.length) }, card), acts, tip);
    card.focus({ preventScroll: true });
  }
}

/* Quiz: vier Antworten, eine stimmt. Die falschen sind Antworten anderer Karten aus dem Stapel. */
function viewQuiz(d) {
  const back = '#/stapel/' + d.id, items = shuffle([...d.cards]).slice(0, 15).map(c => ({ c, d })), missed = new Set();
  if (new Set(d.cards.map(c => c.a)).size < 4) { location.replace(back); return; }
  tint(d);
  let i = 0;
  next();

  function next() {
    const item = items[i];
    if (!item) return viewResult(items, missed, back, true);
    const { c } = item;
    // Antworten aus demselben Unterthema zuerst, die sind schwerer auszuschließen
    const others = shuffle(d.cards.filter(x => x.a !== c.a)).sort((x, y) => (y.topic === c.topic) - (x.topic === c.topic));
    const wrong = [...new Set(others.map(x => x.a))].slice(0, 3);
    const result = h('p', { class: 'verdict', role: 'status' });
    const foot = h('div', { class: 'answer' });
    const opts = shuffle([c.a, ...wrong]).map((text, n) => {
      const el = h('button', { type: 'button', class: 'opt', onclick: () => choose(el, text) }, h('b', null, 'ABCD'[n]), h('span', null, text));
      el.dataset.ok = text === c.a ? '1' : '';
      return el;
    });
    function choose(el, text) {
      const ok = text === c.a;
      opts.forEach(o => { o.disabled = true; if (o.dataset.ok) o.classList.add('right'); });
      if (!ok) { el.classList.add('wrong'); missed.add(item); rate(c, false, d); }
      bump(1); save(); i++;
      result.textContent = ok ? 'Richtig!' : 'Nicht ganz. Die richtige Antwort ist grün.';
      const go = btn(i < items.length ? 'Weiter' : 'Ergebnis ansehen', next, 'big');
      foot.append(go); go.focus({ preventScroll: true });
      go.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
      onKey = null;
    }
    onKey = e => opts[Number(e.key) - 1]?.click();
    show(...studyHead(i, items.length, back),
      h('div', { class: 'ask' }, h('small', null, c.topic || d.title), h('h1', null, c.q)),
      h('div', { class: 'opts' }, opts), result, foot);
    window.scrollTo(0, 0);
  }
}

/* Ergebnis nach Lernen oder Quiz */
function viewResult(items, missed, back, quiz) {
  onKey = null;
  const total = items.length, good = total - missed.size, one = items.every(x => x.d === items[0].d) && items[0].d;
  const again = [...missed];
  show(
    h('div', { class: 'result' },
      h('div', { class: 'ring', style: `--p:${good / total * 100}`, role: 'img', 'aria-label': `${good} von ${total}` }, h('b', null, `${good}/${total}`)),
      h('h1', null, !missed.size ? 'Alles gewusst!' : good / total >= .7 ? 'Stark gemacht!' : 'Geschafft!'),
      h('p', null, quiz
        ? (missed.size ? `${good} von ${total} richtig. Die falschen Karten liegen jetzt wieder in Fach 1.` : 'Jede Antwort war richtig.')
        : (missed.size ? `${good} von ${total} beim ersten Mal gewusst.` : 'Jede Karte gleich beim ersten Mal.')),
      h('div', { class: 'acts' },
        again.length > 0 && btn(again.length === 1 ? 'Schwierige Karte üben' : `${again.length} schwierige üben`, () => { session++; viewStudy(again, back); }),
        h('a', { class: 'btn ' + (again.length ? 'ghost' : ''), href: '#/' }, 'Zur Startseite'),
        one && h('a', { class: 'btn ghost', href: '#/stapel/' + one.id }, 'Stapel ansehen'))),
    one && h('h2', null, 'Dein Karteikasten'), one && boxesView(one), one && h('p', { class: 'mute' }, nextText(one) + '.'));
  if (good / total >= .7) confetti();
  window.scrollTo(0, 0);
}

/* ---------- 7. Start: die Adresse (#/…) bestimmt die Ansicht ---------- */
let onKey = null, session = 0;                                      // session zählt Seitenwechsel, damit alte Animationen nichts überschreiben
function route() {
  onKey = null; session++;
  const [, view, id] = location.hash.split('/');
  const deck = decks.find(d => d.id === id);
  const all = d => d.cards.map(c => ({ c, d })), due = d => dueCards(d).map(c => ({ c, d }));
  document.body.classList.toggle('focus', /^(lernen|quiz|heute)$/.test(view));
  if (view === 'neu') viewNew();
  else if (view === 'lehrkraft') viewTeacher();
  else if (view === 'teilen' && id) viewShared(id);
  else if (view === 'pruefen' && draft) viewPreview(draft);
  else if (view === 'stapel' && deck) viewDeck(deck);
  else if (view === 'lernen' && deck) viewStudy(due(deck).length ? due(deck) : all(deck), '#/stapel/' + id);
  else if (view === 'quiz' && deck) viewQuiz(deck);
  else if (view === 'heute') viewStudy(decks.flatMap(due), '#/');
  else viewHome();
  app.classList.add('enter');
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);
addEventListener('keydown', e => { if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) onKey?.(e); });
// Safari auf dem iPhone verschluckt sonst den ersten Tipp nach dem Wischen einer Karte.
// Es genügt, dass die Seite überhaupt auf Berührungen hört.
for (const type of ['touchstart', 'touchend']) addEventListener(type, () => {}, { passive: true });
// Datei neben das Feld gezogen: Browser soll sie nicht einfach öffnen
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => e.preventDefault());
// In zwei Fenstern offen: Änderungen aus dem anderen übernehmen, damit nichts überschrieben wird
addEventListener('storage', e => { if (e.key === KEY) { ({ decks, days } = load()); route(); } });
route();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
