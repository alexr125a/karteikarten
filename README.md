# Karteikarten

Web-App, mit der Schüler mit Karteikarten lernen. Die Karten erstellt eine Lehrkraft mit Claude aus einem Hefteintrag.

App öffnen: https://alexr125a.github.io/karteikarten/

**Lehrkraft** (Seite „So erstellst du Karteikarten“): Auftrag kopieren, mit dem Hefteintrag an Claude geben, Datei prüfen und an die Klasse weitergeben.

**Schüler:** Datei in die App laden und lernen.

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
