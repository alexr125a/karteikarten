# Karteikarten – Projektkontext

Test-App für Schüler, eigenständig und unabhängig von anderen Projekten. Nicht in Obsidian aufnehmen.

- Die Datei erstellt immer eine Lehrkraft mit Claude (Ansicht `#/lehrkraft`); Schüler laden sie nur und brauchen kein Claude
- Auf Deutsch antworten, Änderungen kurz und einsteigerfreundlich erklären
- `index.html` (Gerüst), `style.css` (Aussehen), `app.js` (Logik), `sw.js` (Offline-Start); kein Framework, kein Bau-Schritt
- Der Auftrag für Claude steht als `PROMPT` in `app.js`. Ändert sich das Format, müssen `parseCards()`, `deckToText()`, `EXAMPLE`, `beispiel.txt` und `README.md` mitziehen
- Karteikasten: 5 Fächer, Pausen in Tagen stehen in `WAIT`
- Inhalte aus Dateien nur als Text anzeigen (über `h()`), nie mit `innerHTML`
- Daten: `localStorage`, Schlüssel `karteikarten-v1`; keine externen Dienste, da Schüler die App nutzen
- Öffentliches Repository, jeder Push auf `main` geht über GitHub Pages live: https://alexr125a.github.io/karteikarten/
