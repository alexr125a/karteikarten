# Karteikarten

Web-App für Schüler: Hefteintrag von Claude zusammenfassen lassen, Datei hochladen, mit Karteikarten lernen.

1. In der App den Auftrag kopieren.
2. Auftrag und Hefteintrag (Foto oder Text) an Claude geben.
3. Die Textdatei in die App laden, Karten kurz prüfen, lernen.

Zum Ausprobieren liegt `beispiel.txt` bei.

## Dateiformat

```
# Titel
Fach: Biologie

## Unterthema
F: Frage
A: Antwort
```

Auch gewöhnliche Zusammenfassungen mit „Begriff: Erklärung“, Tabellen oder Überschriften werden erkannt, ebenso JSON.

## Technik

HTML, CSS und JavaScript ohne Framework und ohne Bau-Schritt. Karten und Lernstand bleiben im Browser des Geräts (`localStorage`), es gibt keinen Server und keine Konten.
